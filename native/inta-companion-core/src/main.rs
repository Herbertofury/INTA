use inta_companion_core::*;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let number = |index: usize| args.get(index).and_then(|v| v.parse::<u32>().ok());
    let result = match args.first().map(String::as_str) {
        Some("abi") => Some(inta_companion_abi()),
        Some("animate") => number(1).map(|flags| inta_companion_should_animate(flags)),
        Some("duration") => number(1).map(|ms| inta_companion_frame_duration(ms)),
        Some("context") => number(1).map(|context| inta_companion_context_animation(context)),
        Some("action") => number(1).map(|action| inta_companion_action(action)),
        Some("request") => number(1).zip(number(2)).map(|(state,event)| inta_companion_request_transition(state,event)),
        _ => None,
    };
    if let Some(result) = result { println!("{{\"result\":{result}}}"); }
    else {
        eprintln!("Usage: inta-companion abi | animate FLAGS | duration MS | context ID | action ID | request STATE EVENT");
        std::process::exit(2);
    }
}
