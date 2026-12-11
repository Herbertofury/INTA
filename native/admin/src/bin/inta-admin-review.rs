//! Console companion. All responses are local-only, versioned JSON.
use inta_admin::{Library, Result, Shelf};
use serde_json::{Value, json};
use std::io::Write;
use std::process::ExitCode;

fn execute(args: &[String]) -> Result<Value> {
    match args {
        [action,scope,filter @ ..] if action=="list" || action=="export" => {
            let shelf=match scope.as_str() {
                "tools"=>Shelf::Tools,
                "news"=>Shelf::News,
                "review"=>Shelf::Queue,
                _=>return Err("Choose tools, news or review.".into()),
            };
            let lib=Library::local()?;
            let matches=lib.matches(shelf,&filter.join(" "));
            let mut items=Vec::with_capacity(matches.len());
            for i in matches {
                let item=&lib.entries[i];
                let mut record=json!({"key":item.key,"title":item.title,"date":item.date,
                    "url":item.url,"source":item.source,"retained":item.retained,
                    "review":lib.queued(i),"sha256":item.version});
                if action=="export" {
                    // Keep the exact hashed representation, including whitespace.
                    record["snapshot"]=Value::String(item.raw.clone());
                }
                items.push(record);
            }
            Ok(json!({"schema":1,"local":true,"edition":lib.edition,"count":items.len(),"items":items}))
        },
        [action,hash] if action=="save" || action=="remove" =>{
            let mut lib=Library::local()?;
            let i=lib.entries.iter().position(|e|e.version==*hash).ok_or("Unknown record version. List current records first.")?;
            let changed=lib.queued(i)!=(action=="save");
            if changed {lib.toggle(i)?;}
            Ok(json!({"schema":1,"local":true,"sha256":hash,"review":lib.queued(i),"changed":changed}))
        },
        _=> Err("Usage: inta-admin-review (list|export) (news|tools|review) [query]  |  (save|remove) SHA256".into())
    }
}

fn main() -> ExitCode {
    let result = execute(&std::env::args().skip(1).collect::<Vec<_>>());
    let (code, message) = match result {
        Ok(output) => (ExitCode::SUCCESS, output),
        Err(err) => (
            ExitCode::FAILURE,
            json!({"schema":1,"local":true,"error":err.to_string()}),
        ),
    };
    let mut out = std::io::stdout().lock();
    if serde_json::to_writer(&mut out, &message).is_err() || writeln!(out).is_err() {
        return ExitCode::FAILURE;
    }
    code
}
