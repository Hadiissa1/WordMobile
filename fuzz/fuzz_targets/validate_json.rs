//! Fuzzing du validateur : n'importe quels octets ne doivent jamais le faire
//! planter, et un design accepté doit toujours se convertir en types Rust.
//! Lancer : cargo +nightly fuzz run validate_json (depuis la racine du dépôt).
#![no_main]

use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    if let Ok(text) = std::str::from_utf8(data) {
        let report = wordmobile_validator::validate_json(text);
        assert_eq!(report.ok, report.issues.is_empty());
        if report.ok {
            assert!(wordmobile_validator::parse_design(text).is_ok());
        }
    }
});
