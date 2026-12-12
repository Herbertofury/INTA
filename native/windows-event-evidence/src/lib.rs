//! Extract case-local identity fields from one already collected Windows event.
//! This does not collect, verify the origin of, or interpret security events.

use roxmltree::{Document, Node, ParsingOptions};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};

const EVENT_NS: &str = "http://schemas.microsoft.com/win/2004/08/events/event";
pub const MAX_EVENT_BYTES: usize = 1024 * 1024;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Provider {
    pub name: Option<String>,
    /// Lowercase hex with hyphens, no braces. A name is not a GUID alias.
    pub guid: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EventIdentity {
    pub provider: Provider,
    pub channel: String,
    pub event_id: u16,
    pub qualifiers: Option<u16>,
    pub record_id: u64,
    pub timestamp_utc_ns: i128,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ParseFailure {
    TooLarge,
    MalformedXml,
    WrongRoot,
    Missing(&'static str),
    Duplicate(&'static str),
    Invalid(&'static str),
}

fn is_event_element(node: Node<'_, '_>, name: &str) -> bool {
    node.is_element()
        && node.tag_name().namespace() == Some(EVENT_NS)
        && node.tag_name().name() == name
}

fn one<'a, 'input>(
    parent: Node<'a, 'input>,
    field: &'static str,
) -> Result<Node<'a, 'input>, ParseFailure> {
    let mut all = parent
        .children()
        .filter(|node| is_event_element(*node, field));
    let result = all.next().ok_or(ParseFailure::Missing(field))?;
    if all.next().is_some() {
        return Err(ParseFailure::Duplicate(field));
    }
    Ok(result)
}

fn clean_field(value: &str) -> bool {
    !value.is_empty() && !value.chars().any(char::is_control)
}

fn label(node: Node<'_, '_>, field: &'static str) -> Result<String, ParseFailure> {
    if node.children().any(|child| child.is_element()) {
        return Err(ParseFailure::Invalid(field));
    }
    // Keep all text nodes, including valid entity-decoded values.
    let mut value = String::new();
    for text in node
        .children()
        .filter(|child| child.is_text())
        .filter_map(|child| child.text())
    {
        value.push_str(text);
    }
    let value = value.trim();
    if !clean_field(value) {
        return Err(ParseFailure::Invalid(field));
    }
    Ok(value.to_owned())
}

fn unsigned<T: std::str::FromStr>(value: &str, field: &'static str) -> Result<T, ParseFailure> {
    if value.is_empty() || !value.bytes().all(|c| c.is_ascii_digit()) {
        return Err(ParseFailure::Invalid(field));
    }
    value.parse().map_err(|_| ParseFailure::Invalid(field))
}

fn guid(value: &str) -> Result<String, ParseFailure> {
    let value = value
        .strip_prefix('{')
        .and_then(|s| s.strip_suffix('}'))
        .unwrap_or(value);
    if value.len() != 36
        || !value.bytes().enumerate().all(|(i, byte)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                byte == b'-'
            } else {
                byte.is_ascii_hexdigit()
            }
        })
    {
        return Err(ParseFailure::Invalid("Provider.Guid"));
    }
    Ok(value.to_ascii_lowercase())
}

/// Read only the documented System fields, ignoring payload and rendered text.
///
/// The caller owns source verification and case/device binding. A channel
/// record number is not globally unique; even matching these fields does not
/// prove two records are byte-identical or bound to the same device.
pub fn parse_event(xml: &str) -> Result<EventIdentity, ParseFailure> {
    if xml.len() > MAX_EVENT_BYTES {
        return Err(ParseFailure::TooLarge);
    }
    let doc = Document::parse_with_options(
        xml,
        ParsingOptions {
            allow_dtd: false,
            ..ParsingOptions::default()
        },
    )
    .map_err(|_| ParseFailure::MalformedXml)?;
    let root = doc.root_element();
    if !is_event_element(root, "Event") {
        return Err(ParseFailure::WrongRoot);
    }

    let system = one(root, "System")?;
    let node = one(system, "Provider")?;
    let provider_name = node
        .attribute("Name")
        .map(|value| {
            if clean_field(value) {
                Ok(value.to_owned())
            } else {
                Err(ParseFailure::Invalid("Provider.Name"))
            }
        })
        .transpose()?;
    let provider_guid = node.attribute("Guid").map(guid).transpose()?;
    if provider_name.is_none() && provider_guid.is_none() {
        return Err(ParseFailure::Missing("Provider.Name or Guid"));
    }

    let id = one(system, "EventID")?;
    let event_id = unsigned(&label(id, "EventID")?, "EventID")?;
    let qualifiers = id
        .attribute("Qualifiers")
        .map(|value| unsigned(value, "EventID.Qualifiers"))
        .transpose()?;
    let record_id = unsigned(
        &label(one(system, "EventRecordID")?, "EventRecordID")?,
        "EventRecordID",
    )?;
    let channel = label(one(system, "Channel")?, "Channel")?;
    let timestamp = one(system, "TimeCreated")?
        .attribute("SystemTime")
        .ok_or(ParseFailure::Missing("TimeCreated.SystemTime"))?;
    let bytes = timestamp.as_bytes();
    // Do not let a parser normalize leap seconds or truncate precision into
    // the timestamp of a different record.
    if bytes.get(17..19) == Some(b"60")
        || (bytes.get(19) == Some(&b'.')
            && bytes[20..]
                .iter()
                .take_while(|c| c.is_ascii_digit())
                .count()
                > 9)
    {
        return Err(ParseFailure::Invalid("TimeCreated.SystemTime"));
    }
    let timestamp_utc_ns = OffsetDateTime::parse(timestamp, &Rfc3339)
        .map_err(|_| ParseFailure::Invalid("TimeCreated.SystemTime"))?
        .unix_timestamp_nanos();

    Ok(EventIdentity {
        provider: Provider {
            name: provider_name,
            guid: provider_guid,
        },
        channel,
        event_id,
        qualifiers,
        record_id,
        timestamp_utc_ns,
    })
}
