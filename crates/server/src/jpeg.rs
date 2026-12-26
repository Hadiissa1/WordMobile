//! Vérification d'une photo JPEG reçue (docs/56), sans la décompresser.
//!
//! Même principe que [`crate::png`] : le serveur lit la structure du fichier
//! et le **réécrit** en ne gardant que ce qui sert à l'affichage. Le lieu, la
//! date et le modèle d'appareil qu'un téléphone écrit dans ses photos (EXIF,
//! XMP, commentaires) ne sont jamais enregistrés, et rien ne peut être caché
//! après la fin.

use crate::png::MAX_SIDE;

#[derive(Debug, PartialEq, Eq)]
pub struct Jpeg {
    pub width: u32,
    pub height: u32,
    /// La photo réécrite, sans métadonnées.
    pub bytes: Vec<u8>,
}

const INCOMPLETE: &str = "photo JPEG incomplète";
const ICC: &[u8] = b"ICC_PROFILE\0";

/// Vérifie et nettoie un JPEG. L'erreur est une phrase pour la personne.
pub fn clean(input: &[u8]) -> Result<Jpeg, &'static str> {
    let mut rest = input
        .strip_prefix(b"\xFF\xD8")
        .ok_or("ce n'est pas une photo JPEG")?;
    let mut out = Vec::with_capacity(input.len());
    out.extend_from_slice(b"\xFF\xD8");
    let mut size = None;
    let mut has_image = false;
    loop {
        // Un marqueur peut être précédé d'octets de remplissage 0xFF.
        while rest.starts_with(b"\xFF\xFF") {
            rest = &rest[1..];
        }
        let [0xFF, kind, tail @ ..] = rest else {
            return Err(INCOMPLETE);
        };
        let kind = *kind;
        if kind == 0xD9 {
            out.extend_from_slice(b"\xFF\xD9");
            break;
        }
        let len = match tail {
            [a, b, ..] => usize::from(u16::from_be_bytes([*a, *b])),
            _ => return Err(INCOMPLETE),
        };
        if len < 2 || len > tail.len() {
            return Err(INCOMPLETE);
        }
        let data = &tail[2..len];
        let kept = match kind {
            // Image de base ou progressive : ce que tous les téléphones lisent.
            0xC0..=0xC2 => {
                if size.replace(frame(data)?).is_some() {
                    return Err("photo JPEG mal formée (deux images)");
                }
                true
            }
            // Tables de compression, et intervalle de reprise.
            0xC4 | 0xDB | 0xDD => true,
            0xDA if size.is_none() => return Err("photo JPEG mal formée (en-tête)"),
            0xDA => true,
            // JFIF, profil de couleur, transformation Adobe.
            0xE0 => data.starts_with(b"JFIF\0"),
            0xE2 => data.starts_with(ICC),
            0xEE => data.starts_with(b"Adobe"),
            0xE1..=0xEF | 0xFE => false,
            _ => return Err("photo JPEG d'un genre inconnu"),
        };
        if kept {
            out.extend_from_slice(&[0xFF, kind]);
            out.extend_from_slice(&tail[..len]);
        }
        rest = &tail[len..];
        if kind == 0xDA {
            // L'image : jusqu'au prochain vrai marqueur. 0xFF00 est un octet
            // 0xFF de l'image, 0xFFD0 à 0xFFD7 des points de reprise.
            let end = rest
                .windows(2)
                .position(|w| w[0] == 0xFF && !matches!(w[1], 0x00 | 0xD0..=0xD7 | 0xFF))
                .ok_or(INCOMPLETE)?;
            has_image |= end > 0;
            out.extend_from_slice(&rest[..end]);
            rest = &rest[end..];
        }
    }
    match size {
        Some((width, height)) if has_image => Ok(Jpeg {
            width,
            height,
            bytes: out,
        }),
        _ => Err("photo JPEG vide"),
    }
}

/// Largeur et hauteur, dans l'en-tête de l'image.
fn frame(d: &[u8]) -> Result<(u32, u32), &'static str> {
    let [8, h1, h2, w1, w2, parts, ..] = *d else {
        return Err("photo JPEG mal formée (en-tête)");
    };
    if !matches!(parts, 1 | 3 | 4) || d.len() != 6 + 3 * usize::from(parts) {
        return Err("photo JPEG mal formée (en-tête)");
    }
    let width = u32::from(u16::from_be_bytes([w1, w2]));
    let height = u32::from(u16::from_be_bytes([h1, h2]));
    if width == 0 || height == 0 {
        return Err("photo JPEG vide");
    }
    if width > MAX_SIDE || height > MAX_SIDE {
        return Err("photo trop grande (4096 pixels de côté au plus)");
    }
    Ok((width, height))
}

#[cfg(test)]
mod tests {
    use super::*;

    const PHOTO: &[u8] = include_bytes!("../tests/photos/photo.jpg");

    fn segment(kind: u8, data: &[u8]) -> Vec<u8> {
        let mut s = vec![0xFF, kind];
        s.extend_from_slice(&(data.len() as u16 + 2).to_be_bytes());
        s.extend_from_slice(data);
        s
    }

    #[test]
    fn a_plain_photo_is_kept_as_it_is() {
        let j = clean(PHOTO).unwrap();
        assert_eq!((j.width, j.height), (48, 32));
        assert_eq!(j.bytes, PHOTO);
    }

    #[test]
    fn place_date_and_hidden_bytes_are_removed() {
        let mut photo = PHOTO[..2].to_vec();
        photo.extend(segment(0xE1, b"Exif\0\0GPS 48.85 2.35"));
        photo.extend(segment(0xFE, b"chez moi"));
        photo.extend(segment(0xE2, b"MPF\0autre image"));
        photo.extend_from_slice(&PHOTO[2..]);
        photo.extend_from_slice(b"<script>");
        assert_eq!(clean(&photo).unwrap().bytes, PHOTO);
    }

    #[test]
    fn broken_files_are_refused() {
        for n in 0..PHOTO.len() {
            assert!(clean(&PHOTO[..n]).is_err(), "coupée à {n}");
        }
        assert!(clean(b"<html>").is_err());
        // Sans image, ou trop grande.
        assert!(clean(b"\xFF\xD8\xFF\xD9").is_err());
        let mut big = PHOTO.to_vec();
        let at = big.windows(2).position(|w| w == b"\xFF\xC0").unwrap();
        big[at + 5] = 0xFF;
        assert!(clean(&big).unwrap_err().contains("trop grande"));
    }
}
