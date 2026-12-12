mod reviewed_readback;

fn main() {
    let path = "../../assets/inta-brand/application-64.png";
    println!("cargo:rerun-if-changed={path}");
    let mut reader = png::Decoder::new(std::fs::File::open(path).unwrap())
        .read_info()
        .unwrap();
    let mut buf = vec![0; reader.output_buffer_size()];
    let info = reader.next_frame(&mut buf).unwrap();
    assert_eq!(
        (info.width, info.height, info.color_type),
        (64, 64, png::ColorType::Rgba)
    );
    let out = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
    std::fs::write(out.join("mark.rgba"), buf).unwrap();
    let source = "../../data/field-notes.json";
    println!("cargo:rerun-if-changed={source}");
    let fields: serde_json::Value =
        serde_json::from_slice(&std::fs::read(source).unwrap()).unwrap();
    let mut entries = Vec::new();
    for note in fields["notes"].as_array().unwrap() {
        let field = |k: &str| note[k].as_str().unwrap();
        let mut text = format!(
            "{}\nReviewed {}   /   {}\n\n{}\n\n{}\n",
            field("title"),
            field("reviewedAt"),
            field("id"),
            field("symptom"),
            field("firstAction")
        );
        for (i, item) in note["steps"].as_array().unwrap().iter().enumerate() {
            text.push_str(&format!("{}. {}\n", i + 1, item.as_str().unwrap()));
        }
        text.push_str(&format!(
            "\nExpected result\n{}\n\nIf unresolved\n{}\n\nSources\n",
            field("expected"),
            field("ifUnresolved")
        ));
        for url in note["sourceUrls"].as_array().unwrap() {
            text.push_str(url.as_str().unwrap());
            text.push('\n');
        }
        entries.push(text);
    }
    assert!(!entries.is_empty());
    std::fs::write(out.join("notes.txt"), entries.join("\x0c")).unwrap();
    let release = "../../data/reviewed-fix-preview.json";
    let digest = "../../data/reviewed-fix-preview.sha256";
    println!("cargo:rerun-if-changed={release}");
    println!("cargo:rerun-if-changed={digest}");
    let catalog = reviewed_readback::render(
        &std::fs::read(release).expect("Offline reviewed catalog is missing"),
        std::fs::read_to_string(digest).expect("Offline reviewed catalog pin is missing").trim(),
    ).expect("Offline reviewed catalog did not match the reviewed contract");
    std::fs::write(out.join("reviewed-recovery.txt"), catalog).unwrap();
}
