//! Vérifie un profil de cible avant de l'ajouter à une équipe ou de le
//! proposer au catalogue (docs/42) :
//!
//! ```text
//! cargo run -p wordmobile-profiles --example check -- mon-profil.json
//! ```

use std::process::ExitCode;

fn main() -> ExitCode {
    let files: Vec<String> = std::env::args().skip(1).collect();
    if files.is_empty() {
        eprintln!("usage : check <profil.json>...");
        return ExitCode::from(2);
    }
    let mut ok = true;
    for file in files {
        let problems = match std::fs::read_to_string(&file) {
            Ok(text) => match wordmobile_profiles::parse(&text) {
                Ok(p) => {
                    println!("{file} : accepté ({} {}, {})", p.name, p.version, p.id);
                    continue;
                }
                Err(problems) => problems,
            },
            Err(e) => vec![e.to_string()],
        };
        ok = false;
        eprintln!("{file} : refusé, {} problème(s)", problems.len());
        for p in problems {
            eprintln!("  - {p}");
        }
    }
    if ok {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}
