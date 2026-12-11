#![cfg_attr(all(target_os = "windows", not(test)), windows_subsystem = "windows")]
use gpui::{
    App, Bounds, ClipboardItem, Context, FocusHandle, KeyDownEvent, ScrollHandle, TitlebarOptions,
    Window, WindowBounds, WindowOptions, div, prelude::*, px, rgb, size,
};
use inta_admin::{Library, Shelf};

const CANVAS: u32 = 0x101119;
const PANEL: u32 = 0x1a1c27;
const LINE: u32 = 0x353747;
const TEXT: u32 = 0xf4f5f9;
const IRIS: u32 = 0x9ca4ff;
const MUTED: u32 = 0xb3b6c9;
const AMBER: u32 = 0xf2b96b;

#[derive(Clone, Copy)]
enum Action {
    Go(Shelf),
    Clear,
    Select(usize),
    Queue,
    Copy,
    Source,
    Evidence,
}

struct Desk {
    library: Library,
    shelf: Shelf,
    query: String,
    matches: Vec<usize>,
    selected: usize,
    raw: bool,
    status: String,
    focus: FocusHandle,
    rows: ScrollHandle,
    inspector: ScrollHandle,
}
impl Desk {
    fn new(library: Library, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let focus = cx.focus_handle();
        window.focus(&focus, cx);
        let shelf = Shelf::Tools;
        let matches = library.matches(shelf, "");
        Self {
            library,
            shelf,
            matches,
            focus,
            query: String::new(),
            selected: 0,
            raw: false,
            status: String::new(),
            rows: ScrollHandle::new(),
            inspector: ScrollHandle::new(),
        }
    }
    fn filter(&mut self, selected: usize) {
        self.matches = self.library.matches(self.shelf, &self.query);
        self.select(selected);
    }
    fn select(&mut self, i: usize) {
        self.selected = i.min(self.matches.len().saturating_sub(1));
        self.rows.scroll_to_item(self.selected);
        self.inspector.set_offset(Default::default());
        self.status.clear();
    }
    fn apply(&mut self, action: Action, cx: &mut Context<Self>) {
        match action {
            Action::Go(shelf) => {
                self.shelf = shelf;
                self.query.clear();
                self.filter(0)
            }
            Action::Clear => {
                self.query.clear();
                self.filter(0)
            }
            Action::Select(i) => self.select(i),
            _ => {
                let Some(&i) = self.matches.get(self.selected) else {
                    return;
                };
                let entry = &self.library.entries[i];
                match action {
                    Action::Copy => {
                        cx.write_to_clipboard(ClipboardItem::new_string(entry.citation()));
                        self.status = "Source citation copied".into();
                    }
                    Action::Source => cx.open_url(&entry.url),
                    Action::Evidence => {
                        self.raw = !self.raw;
                        self.inspector.set_offset(Default::default())
                    }
                    Action::Queue => {
                        let saved = self.library.queued(i);
                        match self.library.toggle(i) {
                            Ok(()) => {
                                self.filter(self.selected);
                                self.status = if saved {
                                    "Removed from review"
                                } else {
                                    "Saved for review"
                                }
                                .into();
                            }
                            Err(error) => self.status = format!("Could not save. {error}"),
                        }
                    }
                    _ => unreachable!(),
                }
            }
        }
        cx.notify();
    }
    fn key(&mut self, event: &KeyDownEvent, _: &mut Window, cx: &mut Context<Self>) {
        let key = &event.keystroke;
        let ctrl = key.modifiers.control || key.modifiers.platform;
        if key.modifiers.alt {
            return;
        }
        let action = match (ctrl, key.key.as_str()) {
            (true, "1") => Action::Go(Shelf::Tools),
            (true, "2") => Action::Go(Shelf::News),
            (true, "3") => Action::Go(Shelf::Queue),
            (true, "k") | (false, "escape") => Action::Clear,
            (true, "c") => Action::Copy,
            (true, "e") => Action::Evidence,
            (true, "o") => Action::Source,
            (false, "enter") => Action::Queue,
            (false, "up") => Action::Select(self.selected.saturating_sub(1)),
            (false, "down") => Action::Select(self.selected + 1),
            _ => {
                match (ctrl, key.key.as_str()) {
                    (false, "backspace") => {
                        self.query.pop();
                    }
                    (false, "space") => self.query.push(' '),
                    (true, "v") => {
                        if let Some(s) = cx.read_from_clipboard().and_then(|v| v.text()) {
                            self.query
                                .push_str(&s.split_whitespace().collect::<Vec<_>>().join(" "))
                        }
                    }
                    (false, s) => {
                        if let Some(c) = key
                            .key_char
                            .as_deref()
                            .or_else(|| (s.chars().count() == 1).then_some(s))
                        {
                            self.query.extend(c.chars().filter(|c| !c.is_control()))
                        } else {
                            return;
                        }
                    }
                    _ => return,
                }
                self.filter(0);
                cx.notify();
                return;
            }
        };
        if !event.is_held || matches!(action, Action::Select(_)) {
            self.apply(action, cx)
        }
    }
    fn button(
        id: &'static str,
        label: impl Into<String>,
        action: Action,
        active: bool,
        cx: &mut Context<Self>,
    ) -> impl IntoElement {
        div()
            .id(id)
            .debug_selector(move || id.to_string())
            .rounded_md()
            .cursor_pointer()
            .border_1()
            .border_color(rgb(if active { IRIS } else { LINE }))
            .bg(rgb(if active { 0x333859 } else { PANEL }))
            .text_color(rgb(if active { TEXT } else { MUTED }))
            .px(px(10.))
            .py(px(7.))
            .hover(|b| b.bg(rgb(0x353957)).text_color(rgb(TEXT)))
            .on_click(cx.listener(move |this, _, _, cx| this.apply(action, cx)))
            .child(label.into())
    }
}
impl Render for Desk {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let compact = window.viewport_size().width < px(900.);
        let list = div()
            .id("records")
            .flex_1()
            .min_h_0()
            .overflow_y_scroll()
            .track_scroll(&self.rows)
            .children(self.matches.iter().enumerate().map(|(index, &i)| {
                let selected = self.selected == index;
                let item = &self.library.entries[i];
                div()
                    .id(("entry", index))
                    .debug_selector(move || format!("entry-{index}"))
                    .p_3()
                    .mb_1()
                    .rounded_md()
                    .cursor_pointer()
                    .bg(rgb(if selected { 0x2d304d } else { PANEL }))
                    .border_l_2()
                    .border_color(rgb(if selected { IRIS } else { PANEL }))
                    .hover(|s| s.bg(rgb(0x333648)))
                    .on_click(
                        cx.listener(move |desk, _, _, cx| desk.apply(Action::Select(index), cx)),
                    )
                    .child(
                        div()
                            .text_sm()
                            .text_color(rgb(if self.library.queued(i) { AMBER } else { MUTED }))
                            .child(format!(
                                "{}{}  ·  {}",
                                if self.library.queued(i) {
                                    "Saved   "
                                } else {
                                    ""
                                },
                                item.source,
                                item.date
                            )),
                    )
                    .child(div().mt_1().child(item.title.clone()))
            }));
        let detail = div()
            .id("inspector")
            .flex_1()
            .min_w_0()
            .overflow_y_scroll()
            .track_scroll(&self.inspector)
            .bg(rgb(PANEL))
            .rounded_lg()
            .p_4();
        let detail = if let Some(&i) = self.matches.get(self.selected) {
            let saved = self.library.queued(i);
            let item = &self.library.entries[i];
            let evidence: serde_json::Value =
                serde_json::from_str(&item.raw).expect("validated at import");
            let tool = &evidence["item"];
            let sections = [
                ("Best for", &tool["bestFor"]),
                ("Access", &tool["pricing"]),
                ("Before use", &tool["cautions"]),
                ("Verification", &tool["evidenceStatus"]),
                ("Publisher guidance", &evidence["evidence"]["note"]),
            ];
            detail
                .child(
                    div()
                        .text_color(rgb(if item.retained { AMBER } else { IRIS }))
                        .child(format!(
                            "{}  ·  {}{}",
                            item.source,
                            item.date,
                            if item.retained {
                                "  ·  Saved edition"
                            } else {
                                ""
                            }
                        )),
                )
                .child(div().my_3().text_xl().child(item.title.clone()))
                .child(
                    div()
                        .flex()
                        .flex_wrap()
                        .gap_2()
                        .mb_4()
                        .child(Self::button(
                            "queue",
                            if saved {
                                "Remove from review"
                            } else {
                                "Save for review"
                            },
                            Action::Queue,
                            saved,
                            cx,
                        ))
                        .child(Self::button(
                            "source",
                            "Open source",
                            Action::Source,
                            false,
                            cx,
                        ))
                        .child(Self::button(
                            "copy",
                            "Copy citation",
                            Action::Copy,
                            false,
                            cx,
                        ))
                        .child(Self::button(
                            "evidence",
                            "Full record",
                            Action::Evidence,
                            self.raw,
                            cx,
                        )),
                )
                .child(div().text_color(rgb(MUTED)).child(item.summary.clone()))
                .children(sections.into_iter().filter_map(|(label, value)| {
                    value.as_str().map(|value| {
                        div()
                            .mt_4()
                            .child(div().text_color(rgb(IRIS)).mb_1().child(label))
                            .child(value.to_string())
                    })
                }))
                .child(div().mt_4().text_color(rgb(IRIS)).child("Source"))
                .child(
                    div()
                        .text_sm()
                        .whitespace_normal()
                        .child(item.url.replace('/', "/\u{200b}").replace('-', "-\u{200b}")),
                )
                .when(self.raw, |d| {
                    d.child(
                        div()
                            .id("evidence-text")
                            .overflow_x_scroll()
                            .mt_4()
                            .font_family("Consolas")
                            .text_sm()
                            .child(item.raw.clone()),
                    )
                })
        } else {
            detail.child(if self.shelf == Shelf::Queue && self.query.is_empty() {
                "Save a tool or story to build a local review list."
            } else {
                "Nothing matches. Press Esc to clear the filter."
            })
        };
        div().size_full().flex().flex_col().gap_2().p(px(18.)).font_family("Segoe UI").text_size(px(15.))
            .bg(rgb(CANVAS)).text_color(rgb(TEXT)).track_focus(&self.focus).on_key_down(cx.listener(Self::key))
            .child(div().flex().items_center().justify_between()
                .child(div().text_lg().child("INTA   /   Review desk"))
                .child(div().text_color(rgb(MUTED)).text_sm().child(format!("Local only    ·    News edition  {}",self.library.edition))))
            .child(div().flex().items_center().gap_2()
                .child(Self::button("tools","Tools   1",Action::Go(Shelf::Tools),self.shelf==Shelf::Tools,cx))
                .child(Self::button("news","News   2",Action::Go(Shelf::News),self.shelf==Shelf::News,cx))
                .child(Self::button("saved",format!("Review ({})   3",self.library.queue_count()),Action::Go(Shelf::Queue),self.shelf==Shelf::Queue,cx))
                .child(div().flex_1().min_w_0().truncate().text_color(rgb(if self.query.is_empty(){MUTED}else{TEXT}))
                    .child(if self.query.is_empty(){"Type to search all fields".to_string()}else{format!("Search   {}",self.query)}))
                .child(div().text_sm().text_color(rgb(MUTED)).child(format!("{} results",self.matches.len())))
                .when(!self.query.is_empty(),|d|d.child(Self::button("clear","Clear",Action::Clear,false,cx))))
            .child(div().flex().flex_1().min_h_0().gap_2()
                .child(div().w(px(if compact{280.}else{384.})).flex().flex_col().child(list)).child(detail))
            .child(div().flex().flex_wrap().justify_between().text_sm().text_color(rgb(MUTED))
                .child("Ctrl 1–3   Switch list     ↑ ↓   Select     Enter   Save / remove     Ctrl C   Copy     Ctrl E   Record     Ctrl O   Source")
                .child(div().text_color(rgb(AMBER)).child(self.status.clone())))
    }
}

struct Unavailable(String);
impl Render for Unavailable {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().p_6().bg(rgb(CANVAS)).font_family("Segoe UI").text_color(rgb(TEXT))
            .child(div().text_xl().mb_4().child("INTA Admin could not open the local review desk"))
            .child(div().text_color(rgb(AMBER)).child(self.0.clone()))
            .child(div().mt_4().child("Close other copies of Admin and retry. If this continues, check access to %LOCALAPPDATA%\\INTA\\Admin and preserve the review database for recovery."))
    }
}

fn main() {
    let library = Library::local();
    gpui_platform::application().run(move |cx: &mut App| {
        cx.on_window_closed(|cx, _| {
            if cx.windows().is_empty() {
                cx.quit()
            }
        })
        .detach();
        let bounds = Bounds::centered(None, size(px(1150.), px(760.)), cx);
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(bounds)),
            window_min_size: Some(size(px(740.), px(480.))),
            titlebar: Some(TitlebarOptions {
                title: Some("INTA Admin".into()),
                ..Default::default()
            }),
            ..Default::default()
        };
        match library {
            Ok(library) => cx
                .open_window(options, move |window, cx| {
                    cx.new(|cx| Desk::new(library, window, cx))
                })
                .detach_and_log_err(cx),
            Err(error) => cx
                .open_window(options, move |_, cx| {
                    cx.new(|_| Unavailable(error.to_string()))
                })
                .detach_and_log_err(cx),
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use gpui::{Modifiers, TestAppContext};
    use rusqlite::Connection;
    #[gpui::test]
    fn review_workflow(cx: &mut TestAppContext) {
        let lib = Library::open(Connection::open_in_memory().unwrap()).unwrap();
        let (desk, cx) = cx.add_window_view(|window, cx| Desk::new(lib, window, cx));
        cx.simulate_resize(size(px(800.), px(575.)));
        cx.simulate_keystrokes("d e f e n d e r");
        desk.read_with(cx, |d, _| {
            assert_eq!(d.query, "defender");
            assert!(d.matches.len() < d.library.entries.len());
            assert!(
                d.matches
                    .iter()
                    .any(|&i| d.library.entries[i].key == "tool:defender-offline")
            )
        });
        cx.simulate_keystrokes("enter");
        cx.simulate_keystrokes("ctrl-2");
        cx.simulate_keystrokes("down");
        cx.simulate_keystrokes("enter");
        cx.simulate_resize(size(px(1400.), px(800.)));
        cx.run_until_parked();
        let tab = cx.debug_bounds("saved").unwrap();
        cx.simulate_click(tab.center(), Modifiers::default());
        desk.read_with(cx, |d, _| {
            assert_eq!(d.shelf, Shelf::Queue);
            assert_eq!(d.matches.len(), 2);
        });
        cx.simulate_keystrokes("ctrl-e");
        cx.simulate_keystrokes("enter");
        desk.read_with(cx, |d, _| {
            assert!(d.raw);
            assert_eq!(d.library.queue_count(), 1);
        });
    }
}
