// The board (left column): every district (space) of the village at a glance, in a carved
// oak frame with gold corners. Each district is a small iron-framed card (gold when shown,
// red lacquer when a hero needs you) with, without clicking: its banner and name, how many
// sessions (terminals) and heroes (agents) it holds, a count per state (gems: on a quest /
// help / to turn in / resting), then each of its quests (tabs) on one line with its state and
// the portraits of its heroes. Text always sits on flat enamel or parchment, never on texture.
// Click a district: go there; a quest line: show that quest.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, agents, run, props } from "herdr";
import { district, clip, heroOf } from "./kit.js";
import { gradient } from "./kit.js";
import { t } from "./i18n.js";
import { DEMO_SPACES, DEMO_AGENTS } from "./demo.js";
import { P, TITRE, frame, frameT, bar, pic, txt, title, button, gem, mark, banner, portrait, well } from "./ui.js";

const ORDER = ["blocked", "done", "working", "idle"];
const COLOR = { blocked: P.blocked, done: P.done, working: P.working, idle: P.idle };
const STATE = new Proxy({}, { get: (_o, k) => ({ mot: t("board")[k], color: COLOR[k] }) });

const ORDER_KEY = "wocc.machines.order"; // [local-fix] drag to reorder: the machines' order
const FOLD_KEY = "wocc.machines.folded"; // [local-fix] group by machine: which machines are folded

export default class Tableau {
  // [local-fix] group by machine: one foldable heading per machine, this computer first
  folded() {
    if (!this.fold) {
      try { this.fold = new Set(JSON.parse(localStorage.getItem(FOLD_KEY) ?? "[]")); } catch { this.fold = new Set(); }
    }
    return this.fold;
  }

  // [local-fix] drag to reorder. A drag is { kind: "machine" | "space" | "tab", id, group };
  // it only lands on the same kind in the same group (a space stays on its machine, a tab in its space).
  grab(el, kind, id, group) {
    return el.on_mouse_down("left", () => { this.drag = { kind, id, group }; this.over = null; });
  }

  // Makes `el` a landing place; `ids` is the shown order, `drop(from, to)` does the move.
  land(el, kind, id, group, ids, drop) {
    const d = this.drag;
    const mine = (x) => x && x.kind === kind && x.group === group;
    const target = mine(d) && this.over === id && d.id !== id;
    const after = target && ids.indexOf(d.id) < ids.indexOf(id);
    return el.relative()
      .on_mouse_move((e, cx) => {
        if (!this.drag) return;
        if (e.pressed_button !== "left") { this.drag = null; this.over = null; cx.notify(); return; } // released outside
        if (mine(this.drag) && this.over !== id) { this.over = id; cx.notify(); }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.drag;
        if (!mine(from)) return;
        this.drag = null; this.over = null;
        if (from.id !== id && ids.includes(from.id)) drop(from.id, id);
        cx.notify();
      })
      .when(mine(d) && d.id === id && this.over !== null && this.over !== id, (e) => e.opacity(0.5))
      .when(target, (e) => e.child(((b) => (after ? b.bottom(0) : b.top(0)))(div().absolute().left(0).right(0).h(3).bg(P.goldHi))));
  }

  machineOrder() {
    if (!this.order) {
      try { this.order = JSON.parse(localStorage.getItem(ORDER_KEY) ?? "[]"); } catch { this.order = []; }
    }
    return this.order;
  }

  moveMachine(ids, from, to) {
    const list = ids.filter((x) => x !== from);
    list.splice(ids.indexOf(to), 0, from);
    this.order = list;
    try { localStorage.setItem(ORDER_KEY, JSON.stringify(list)); } catch {}
  }

  machineHead(m, mine, all) {
    const key = m ?? "";
    const shut = this.folded().has(key);
    const ids = new Set(mine.map((sp) => sp.id));
    const heroes = all.filter((a) => ids.has(a.space));
    // folded: the states that want the user stay visible on the heading
    const calls = shut ? ["blocked", "done"].map((st) => [st, heroes.filter((a) => a.status === st).length]).filter(([, n]) => n > 0) : [];
    const here = mine.some((sp) => sp.active);
    return h_flex().id(`machine-${m ?? "local"}`).flex_none().h(28).mx(2).mt(8).px(6).gap(6).items_center().rounded(2).cursor_pointer()
      .bg(P.night).hover((s) => s.bg("#ffffff10"))
      .tooltip(shut ? "Click to unfold · drag to move" : "Click to fold · drag to move")
      .on_click((_e, cx) => {
        if (shut) this.folded().delete(key); else this.folded().add(key);
        try { localStorage.setItem(FOLD_KEY, JSON.stringify([...this.folded()])); } catch {}
        cx.notify();
      })
      .child(txt(shut ? "+" : "-", 16, P.goldHi, 800).w(10).flex_none())
      .child(title(m ? m.toUpperCase() : "This computer", 14, here ? P.goldHi : P.cream).flex_1().min_w(0).truncate())
      .children(calls.map(([st, n]) => h_flex().flex_none().gap(2).items_center().child(gem(st, true)).child(txt(String(n), 14, COLOR[st], 700))))
      .child(txt(String(mine.length), 14, P.muted, 700).flex_none());
  }

  grouped(list, all) {
    const all1 = spaces().map((sp) => sp.id);
    const moveSpace = (from, to) => run("space.move", { id: from, index: all1.indexOf(to) + 1 });
    const cards = (mine) => {
      const ids = mine.map((sp) => sp.id);
      return mine.map((sp) => this.land(this.district(sp, all), "space", sp.id, sp.machine ?? "", ids, moveSpace));
    };
    const rank = (k) => { const i = this.machineOrder().indexOf(k); return i < 0 ? Infinity : i; };
    const keys = [...new Set(list.map((sp) => sp.machine ?? ""))] // "": this computer
      .sort((a, b) => (rank(a) === rank(b) ? (a < b ? -1 : 1) : rank(a) - rank(b)));
    if (!keys.some(Boolean)) return cards(list); // one computer: no headings
    return keys.map((k) => {
      const mine = list.filter((sp) => (sp.machine ?? "") === k);
      const block = v_flex().id(`machine-bloc-${k || "local"}`).flex_none()
        .child(this.grab(this.machineHead(k || null, mine, all), "machine", k, ""))
        .children(this.folded().has(k) ? [] : cards(mine));
      return this.land(block, "machine", k, "", keys, (from, to) => this.moveMachine(keys, from, to));
    });
  }

  heading(text, extra) {
    return div().relative().flex_none().h(30)
      .children(bar("bandeau"))
      .child(h_flex().absolute().left(24).right(24).top(0).bottom(0).gap(8).items_center()
        .child(title(text, 17, P.goldHi).flex_1())
        .when(Boolean(extra), (e) => e.child(txt(extra, 14, P.muted, 700))));
  }

  // One state counter: a gem, the number, the word, on a flat enamel well.
  chip(st, n) {
    const s = STATE[st];
    const b = st === "blocked";
    return well(h_flex().flex_none().h(22).pl(3).pr(7).gap(3).items_center().rounded(2),
      { bg: b ? "#4a1418" : P.night, lit: b ? "#a0303a" : "#3e3040" })
      .child(gem(st, true))
      .child(txt(`${n} ${s.mot}`, 14, b ? "#ffd8cc" : P.parch, 700));
  }

  quest(sp, tab, heroes) {
    const st = tab.status;
    const on = sp.active && tab.active;
    const name = tab.named ? tab.name : (heroes[0]?.title && heroes[0].title !== heroes[0].program?.name ? heroes[0].title : t("questN", tab.index));
    const fg = on ? P.ink2 : st === "blocked" ? "#ffd8cc" : P.cream;
    let line = h_flex().id(`quete-${tab.id}`).relative().h(28).pl(5).pr(4).gap(6).items_center().rounded(2).cursor_pointer()
      .bg(on ? P.parch : st === "blocked" ? "#3a1216" : "#00000000").hover((s) => s.bg(on ? P.parch : "#ffffff10"))
      .tooltip(t("questTip", tab.index, tab.name, tab.panes))
      .on_click(() => { if (!sp.active) run("space.select", { id: sp.id }); run("tab.select", { id: tab.id }); })
      .child(div().w(16).flex_none().flex().justify_center().child(mark(st) ?? (st ? gem(st, true) : div().size(5).rounded(1).bg(on ? P.inkSoft : P.faint))))
      .child(txt(clip(name, 32), 15, fg, on ? 800 : 700).flex_1().min_w(0).truncate())
      .when(tab.panes > 1, (e) => e.child(txt(`×${tab.panes}`, 14, on ? P.inkSoft : P.dim, 700).flex_none()))
      .child(h_flex().flex_none().gap(2).children(heroes.slice(0, 3).map((a) => portrait(heroOf(a.address, a.program), 22))))
      .when(heroes.length > 3, (e) => e.child(txt(`+${heroes.length - 3}`, 14, on ? P.inkSoft : P.dim, 700).flex_none()));
    if (on) line = line.child(div().absolute().left(0).top(0).bottom(0).w(2).bg(P.wax));
    return line;
  }

  district(sp, all) {
    const d = district(sp);
    const heroes = all.filter((a) => a.space === sp.id);
    const tabs = sp.tabs.filter((t) => !t.settled || t.active);
    const sessions = sp.tabs.reduce((n, t) => n + (t.panes || 0), 0);
    const counts = ORDER.map((st) => [st, heroes.filter((a) => a.status === st).length]).filter(([, n]) => n > 0);
    const blocked = heroes.some((a) => a.status === "blocked");
    const kind = blocked ? "fin-rubis" : sp.active ? "fin-or" : "fin";

    // the district's head: banner, name, sessions and heroes, the big counter
    const head = this.grab(h_flex().id(`quartier-tete-${sp.id}`), "space", sp.id, sp.machine ?? "").h(46).pl(6).pr(4).gap(8).items_center().cursor_pointer()
      .hover((s) => s.bg("#ffffff08"))
      .tooltip(`${d.titre}${sp.machine ? ` @${sp.machine}` : ""} ${t("goThere")}`)
      .on_click(() => run("space.select", { id: sp.id }))
      .child(div().flex_none().mt(-6).child(banner(d)))
      .child(v_flex().flex_1().min_w(0).gap(0)
        .child(txt(`${d.num} · ${d.nom}`, 18, sp.active ? P.goldHi : P.cream, 800).truncate())
        .child(txt(`${t("sessions", sessions)} · ${t("heroes", heroes.length)}`, 14, P.muted, 700).truncate()))
      .child(div().relative().flex_none().size(32).tooltip(t("sessionsHere", t("sessions", sessions)))
        .child(pic("medaillon", 32, 32).absolute().left(0).top(0))
        .child(div().absolute().left(0).top(0).size(32).flex().items_center().justify_center()
          .child(div().font_family(TITRE).font_weight(700).text_size(15).text_color(P.goldHi).child(String(sessions)))));

    let inner = v_flex().relative().gap(2).p(6).child(head);
    if (counts.length) inner = inner.child(h_flex().flex_wrap().gap(4).px(2).pb(3).children(counts.map(([st, n]) => this.chip(st, n))));
    inner = inner.child(v_flex().gap(1).children(tabs.map((t) => this.land(this.grab(this.quest(sp, t, heroes.filter((a) => a.tab === t.id)), "tab", t.id, sp.id),
      "tab", t.id, sp.id, tabs.map((x) => x.id), (from, to) => run("tab.move", { id: from, index: sp.tabs.findIndex((x) => x.id === to) + 1 })))));

    let card = div().id(`quartier-${sp.id}`).relative().flex_none().mx(2).mt(6)
      .bg(sp.active ? P.enamelHi : P.enamel)
      .child(inner)
      .children(frame(kind));
    if (blocked && !this.drag) card = card.loop("opacity", { from: 0.86, to: 1, period: 900 });
    return card;
  }

  render(_cx) {
    const demo = Boolean(props()?.demo); // screenshots: generic districts instead of the person's
    const all = demo ? DEMO_AGENTS : agents();
    const list = demo ? DEMO_SPACES : spaces();
    const sessions = list.reduce((n, sp) => n + sp.tabs.reduce((m, t) => m + (t.panes || 0), 0), 0);
    const T = frameT("cadre");
    const add = (id, label, tip, fn) => button(id, [pic("ic-plus", 11, 11), txt(label, 15, P.cream, 800)], fn, { tip }).flex_1();
    return div().id("tableau").on_mouse_up("left", (_e, cx) => { if (this.drag) { this.drag = null; this.over = null; cx.notify(); } }).size_full().relative().bg(P.leather)
      .child(gradient("#2b1e16", "#100b0a", 165))
      .child(v_flex().absolute().left(T).right(T).top(T).bottom(T)
        .child(this.heading(t("districts"), t("sessions", sessions)))
        .child(v_flex().id("quartiers").flex_1().min_h(0).overflow_y_scrollbar().px(2).pb(10)
          .children(this.grouped(list, all)) // [local-fix] group by machine
          .child(h_flex().mx(2).mt(10).gap(6)
            .child(add("nouvelle-quete", t("newQuest"), t("newQuestTip"), () => run("tab.new", {})))
            .child(add("nouveau-quartier", t("newDistrict"), t("newDistrictTip"), () => run("space.new", {}))))))
      .children(frame("cadre"));
  }
}
