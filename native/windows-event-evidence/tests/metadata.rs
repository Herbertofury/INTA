use inta_windows_event_evidence::{MAX_EVENT_BYTES, ParseFailure, parse_event};

// Synthetic single record using documented Windows Event schema.
const BASE: &str = r#"<Event xmlns="http://schemas.microsoft.com/win/2004/08/events/event">
<System>
<Provider Name="INTA-Fixture" Guid="{AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE}" />
<EventID Qualifiers="16">20</EventID>
<TimeCreated SystemTime="2026-12-12T05:00:00.1234567Z" />
<EventRecordID>42</EventRecordID>
<Channel>Application</Channel>
<Computer>Private-Customer-Host</Computer>
<Security UserID="Private-Account" />
</System>
<EventData><Data Name="PATH">Private-Customer-Path</Data></EventData>
<RenderingInfo><Message>Private-Full-Message</Message></RenderingInfo>
</Event>"#;

#[test]
fn metadata_preserves_record_and_provider_without_returning_private_payload() {
    let event = parse_event(BASE).unwrap();
    assert_eq!(event.provider.name.as_deref(), Some("INTA-Fixture"));
    assert_eq!(
        event.provider.guid.as_deref(),
        Some("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee")
    );
    assert_eq!(event.channel, "Application");
    assert_eq!(event.event_id, 20);
    assert_eq!(event.qualifiers, Some(16));
    assert_eq!(event.record_id, 42);
    assert_eq!(event.timestamp_utc_ns % 1_000_000_000, 123_456_700);
    assert!(!format!("{event:?}").contains("Private-"));
}

#[test]
fn matches_offset_representation_without_using_rendered_text() {
    let changed = BASE
        .replace("05:00:00.1234567Z", "00:00:00.1234567-05:00")
        .replace("Private-Full-Message", "different locale");
    assert_eq!(parse_event(&changed), parse_event(BASE));
}

#[test]
fn same_record_number_does_not_erase_provider_channel_time_or_qualifiers() {
    let base = parse_event(BASE).unwrap();
    for (from, to) in [
        ("Application", "System"),
        ("INTA-Fixture", "Different-Provider"),
        ("05:00:00.1234567Z", "05:00:00.1234568Z"),
        ("Qualifiers=\"16\"", "Qualifiers=\"17\""),
    ] {
        let other = parse_event(&BASE.replace(from, to)).unwrap();
        assert_eq!(base.record_id, other.record_id);
        assert_ne!(base, other);
    }
}

#[test]
fn does_not_use_payload_or_different_namespace_to_fill_missing_system_fields() {
    let spoof = BASE
        .replace("<EventRecordID>42</EventRecordID>", "")
        .replace(
            "<EventData>",
            "<EventData><EventRecordID>42</EventRecordID>",
        );
    assert_eq!(
        parse_event(&spoof),
        Err(ParseFailure::Missing("EventRecordID"))
    );
    let spoof = BASE.replace("<Channel>", "<Channel xmlns=\"urn:unrelated\">");
    assert_eq!(parse_event(&spoof), Err(ParseFailure::Missing("Channel")));
}

#[test]
fn rejects_ambiguous_or_invalid_machine_metadata() {
    for (old, new, failure) in [
        (
            "<Channel>Application</Channel>",
            "<Channel>Application</Channel><Channel>System</Channel>",
            ParseFailure::Duplicate("Channel"),
        ),
        (
            "2026-12-12",
            "2026-02-30",
            ParseFailure::Invalid("TimeCreated.SystemTime"),
        ),
        (
            ">20</EventID>",
            ">65536</EventID>",
            ParseFailure::Invalid("EventID"),
        ),
        (
            "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE",
            "not-a-guid",
            ParseFailure::Invalid("Provider.Guid"),
        ),
    ] {
        assert_eq!(parse_event(&BASE.replace(old, new)), Err(failure));
    }
}

#[test]
fn bounds_single_event_and_rejects_dtd_and_unrelated_formats() {
    assert_eq!(
        parse_event(&" ".repeat(MAX_EVENT_BYTES + 1)),
        Err(ParseFailure::TooLarge)
    );
    assert_eq!(
        parse_event(&format!(
            "<!DOCTYPE Event [<!ENTITY example 'data'>]>{BASE}"
        )),
        Err(ParseFailure::MalformedXml)
    );
    assert_eq!(
        parse_event("<Event><System/></Event>"),
        Err(ParseFailure::WrongRoot)
    );
    assert_eq!(
        parse_event(&format!("{BASE}{BASE}")),
        Err(ParseFailure::MalformedXml)
    );
}

#[test]
fn preserves_missing_optional_ids_and_refuses_lossy_instant_conversion() {
    let source = BASE
        .replace(r#" Guid="{AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE}""#, "")
        .replace(r#" Qualifiers="16""#, "");
    let event = parse_event(&source).unwrap();
    assert_eq!(event.provider.guid, None);
    assert_eq!(event.qualifiers, None);
    for bad in ["05:00:60.1234567Z", "05:00:00.12345670001Z"] {
        assert_eq!(
            parse_event(&BASE.replace("05:00:00.1234567Z", bad)),
            Err(ParseFailure::Invalid("TimeCreated.SystemTime")),
        );
    }
}
