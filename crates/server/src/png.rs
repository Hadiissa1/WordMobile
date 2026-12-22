//! Vérification d'une image PNG reçue (étape 7), sans la décompresser.
//!
//! Le serveur ne décode jamais l'image : il lit sa structure (signature,
//! blocs, sommes de contrôle, dimensions) et la **réécrit** en ne gardant que
//! les blocs qui servent à l'affichage. Les textes, dates et données EXIF
//! qu'un outil de capture ajoute (nom d'appareil, chemin de fichier...) ne
//! sont donc pas enregistrés, et rien ne peut être caché après la fin.

/// Largeur et hauteur maximum, en pixels (un téléphone actuel : 1440 × 3200).
pub const MAX_SIDE: u32 = 4096;

const SIGNATURE: &[u8; 8] = b"\x89PNG\r\n\x1a\n";

/// Blocs gardés : l'image elle-même et ses informations de couleur (les
/// captures d'iPhone sont en Display P3, il faut le profil pour comparer).
const KEPT: [&[u8; 4]; 11] = [
    b"IHDR", b"PLTE", b"tRNS", b"IDAT", b"IEND", b"sRGB", b"gAMA", b"cHRM", b"iCCP", b"sBIT",
    b"cICP",
];
/// Taille maximum d'un bloc autre que l'image.
const MAX_SIDE_CHUNK: usize = 64 * 1024;

#[derive(Debug, PartialEq, Eq)]
pub struct Png {
    pub width: u32,
    pub height: u32,
    /// L'image réécrite, sans métadonnées.
    pub bytes: Vec<u8>,
}

const CRC_TABLE: [u32; 256] = {
    let mut table = [0u32; 256];
    let mut n = 0;
    while n < 256 {
        let mut c = n as u32;
        let mut k = 0;
        while k < 8 {
            c = if c & 1 == 1 {
                (c >> 1) ^ 0xEDB8_8320
            } else {
                c >> 1
            };
            k += 1;
        }
        table[n] = c;
        n += 1;
    }
    table
};

/// Somme de contrôle CRC-32 des blocs PNG.
fn crc32(parts: [&[u8]; 2]) -> u32 {
    !parts.into_iter().flatten().fold(u32::MAX, |crc, b| {
        CRC_TABLE[((crc ^ u32::from(*b)) & 0xFF) as usize] ^ (crc >> 8)
    })
}

fn be32(b: &[u8]) -> u32 {
    u32::from_be_bytes([b[0], b[1], b[2], b[3]])
}

/// Vérifie et nettoie un PNG. L'erreur est une phrase pour la personne.
pub fn clean(input: &[u8]) -> Result<Png, &'static str> {
    let mut rest = input
        .strip_prefix(SIGNATURE.as_slice())
        .ok_or("ce n'est pas une image PNG")?;
    let mut out = Vec::with_capacity(input.len());
    out.extend_from_slice(SIGNATURE);
    let mut size: Option<(u32, u32)> = None;
    let mut has_image = false;
    loop {
        if rest.len() < 12 {
            return Err("image PNG incomplète");
        }
        let len = be32(rest) as usize;
        if len > rest.len() - 12 {
            return Err("image PNG incomplète");
        }
        let kind = &rest[4..8];
        let data = &rest[8..8 + len];
        if crc32([kind, data]) != be32(&rest[8 + len..]) {
            return Err("image PNG abîmée (somme de contrôle fausse)");
        }
        if size.is_none() != (kind == b"IHDR") {
            return Err("image PNG mal formée (en-tête)");
        }
        if KEPT.iter().any(|k| k.as_slice() == kind) {
            if kind != b"IDAT" && len > MAX_SIDE_CHUNK {
                return Err("image PNG mal formée (bloc trop gros)");
            }
            out.extend_from_slice(&rest[..12 + len]);
        } else if kind[0].is_ascii_uppercase() {
            return Err("image PNG mal formée (bloc obligatoire inconnu)");
        }
        match kind {
            b"IHDR" => size = Some(header(data)?),
            b"IDAT" => has_image |= len > 0,
            b"IEND" => break,
            _ => {}
        }
        rest = &rest[12 + len..];
    }
    match size {
        Some((width, height)) if has_image => Ok(Png {
            width,
            height,
            bytes: out,
        }),
        _ => Err("image PNG vide"),
    }
}

fn header(d: &[u8]) -> Result<(u32, u32), &'static str> {
    if d.len() != 13 {
        return Err("image PNG mal formée (en-tête)");
    }
    let (width, height) = (be32(d), be32(&d[4..]));
    if width == 0 || height == 0 {
        return Err("image PNG vide");
    }
    if width > MAX_SIDE || height > MAX_SIDE {
        return Err("image trop grande (4096 pixels de côté au plus)");
    }
    let depth_ok = match d[9] {
        0 => matches!(d[8], 1 | 2 | 4 | 8 | 16),
        3 => matches!(d[8], 1 | 2 | 4 | 8),
        2 | 4 | 6 => matches!(d[8], 8 | 16),
        _ => false,
    };
    if !depth_ok || d[10] != 0 || d[11] != 0 || d[12] > 1 {
        return Err("image PNG mal formée (en-tête)");
    }
    Ok((width, height))
}

#[cfg(test)]
mod tests {
    use super::*;

    const CAPTURE: &[u8] = include_bytes!("../../../demos/react-native/captures/accueil-clair.png");

    fn chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut c = (data.len() as u32).to_be_bytes().to_vec();
        c.extend_from_slice(kind);
        c.extend_from_slice(data);
        c.extend_from_slice(&crc32([kind, data]).to_be_bytes());
        c
    }

    /// Place un bloc juste après l'en-tête (8 octets + IHDR de 25 octets).
    fn with_chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut v = CAPTURE[..33].to_vec();
        v.extend(chunk(kind, data));
        v.extend_from_slice(&CAPTURE[33..]);
        v
    }

    #[test]
    fn a_real_capture_is_kept_as_is() {
        let p = clean(CAPTURE).unwrap();
        assert_eq!((p.width, p.height), (786, 1704));
        // Nettoyer deux fois ne change plus rien.
        assert_eq!(clean(&p.bytes).unwrap().bytes, p.bytes);
    }

    #[test]
    fn metadata_and_trailing_data_are_removed() {
        let reference = clean(CAPTURE).unwrap().bytes;
        let mut dirty = with_chunk(b"tEXt", b"Author\0/Users/hadi/secret");
        dirty.extend_from_slice(b"<script>alert(1)</script>");
        assert_eq!(clean(&dirty).unwrap().bytes, reference);
        // Le profil de couleur, lui, est gardé.
        let p3 = clean(&with_chunk(b"iCCP", b"Display P3\0\0xx")).unwrap();
        assert!(p3.bytes.len() > reference.len());
    }

    #[test]
    fn broken_images_are_refused_without_panic() {
        assert!(clean(b"").is_err());
        assert!(clean(b"\xff\xd8\xff\xe0 JPEG").is_err());
        assert!(clean(SIGNATURE).is_err());
        for cut in [9, 20, 33, 40, CAPTURE.len() - 1] {
            assert!(clean(&CAPTURE[..cut]).is_err(), "coupée à {cut}");
        }
        let mut flipped = CAPTURE.to_vec();
        flipped[100] ^= 1;
        assert!(clean(&flipped).is_err());
        assert!(clean(&with_chunk(b"EVIL", b"")).is_err());
        assert!(clean(&with_chunk(b"iCCP", &[0; MAX_SIDE_CHUNK + 1])).is_err());

        // En-têtes interdits : trop grande, vide, profondeur impossible.
        let header = |w: u32, h: u32, depth: u8, color: u8| {
            let mut d = w.to_be_bytes().to_vec();
            d.extend(h.to_be_bytes());
            d.extend([depth, color, 0, 0, 0]);
            let mut v = SIGNATURE.to_vec();
            v.extend(chunk(b"IHDR", &d));
            v.extend(chunk(b"IDAT", b"x"));
            v.extend(chunk(b"IEND", b""));
            clean(&v)
        };
        assert!(header(393, 852, 8, 6).is_ok());
        assert!(header(4097, 10, 8, 6).is_err());
        assert!(header(0, 10, 8, 6).is_err());
        assert!(header(10, 10, 4, 6).is_err());
        assert!(header(10, 10, 8, 5).is_err());
    }
}
