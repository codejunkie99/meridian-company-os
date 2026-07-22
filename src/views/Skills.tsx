import React, { type FormEvent, useEffect, useMemo, useState } from "react";
import { Blocks, ExternalLink, Plus, Trash2, X } from "lucide-react";
import { useStore, companyAgents } from "../lib/store";
import { SKILLS, CATEGORY_META } from "../lib/skills";
import { Avatar, Badge, Empty, Panel } from "../components/primitives";
import type { SkillCategory } from "../lib/types";
import "./skills.css";

type Filter = "all" | SkillCategory;

const CATEGORY_OPTIONS = Object.keys(CATEGORY_META) as SkillCategory[];

export function SkillsView() {
  const { state, dispatch } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const [installTarget, setInstallTarget] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customCategory, setCustomCategory] = useState<SkillCategory>("developer");
  const [customBlurb, setCustomBlurb] = useState("");
  const [armedRemoveId, setArmedRemoveId] = useState<string | null>(null);
  const agents = useMemo(
    () =>
      companyAgents(state, state.activeCompanyId).sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    [state, state.activeCompanyId],
  );
  const allSkills = useMemo(
    () => [...SKILLS, ...state.customSkills],
    [state.customSkills],
  );
  const customSkillIds = useMemo(
    () => new Set(state.customSkills.map((skill) => skill.id)),
    [state.customSkills],
  );
  const skills = useMemo(
    () => (filter === "all" ? allSkills : allSkills.filter((x) => x.category === filter)),
    [allSkills, filter],
  );
  const holdersOf = (skillName: string) =>
    agents.filter((a) => a.skills.includes(skillName));
  const installedCount = useMemo(
    () =>
      agents.reduce(
        (n, a) => n + a.skills.filter((sk) => allSkills.some((r) => r.name === sk)).length,
        0,
      ),
    [agents, allSkills],
  );
  const install = (skillName: string) => {
    const agentId = installTarget[skillName] ?? agents[0]?.id;
    if (!agentId) return;
    dispatch({ type: "toggleSkill", agentId, skill: skillName });
  };
  const closeModal = () => {
    setAdding(false);
    setCustomName("");
    setCustomCategory("developer");
    setCustomBlurb("");
  };
  const submitCustomSkill = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = customName.trim();
    if (!name) return;
    dispatch({
      type: "addCustomSkill",
      name,
      category: customCategory,
      blurb: customBlurb.trim(),
    });
    closeModal();
  };
  const removeCustomSkill = (id: string) => {
    if (armedRemoveId !== id) {
      setArmedRemoveId(id);
      return;
    }
    dispatch({ type: "removeCustomSkill", id });
    setArmedRemoveId(null);
  };

  useEffect(() => {
    if (!adding) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [adding]);

  useEffect(() => {
    if (!armedRemoveId) return;
    const timer = window.setTimeout(() => setArmedRemoveId(null), 4_000);
    return () => window.clearTimeout(timer);
  }, [armedRemoveId]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Skills</h1>
          <div className="sub">
            Installable capabilities - agents learn at runtime, no retraining.{" "}
            <span className="mono">{installedCount}</span> installed across the org.
          </div>
        </div>
        <div className="spacer" />
        <button className="btn primary" onClick={() => setAdding(true)} type="button">
          <Plus size={14} /> Add custom skill
        </button>
        <div className="seg">
          <button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>
            All
          </button>
          {CATEGORY_OPTIONS.map((c) => (
            <button key={c} className={filter === c ? "on" : ""} onClick={() => setFilter(c)}>
              {CATEGORY_META[c].label}
            </button>
          ))}
        </div>
      </div>
      <div className="sk-grid">
        <div className="sk-list">
          {skills.map((skill) => {
            const holders = holdersOf(skill.name);
            const meta = CATEGORY_META[skill.category];
            const isCustom = customSkillIds.has(skill.id);
            const removeArmed = armedRemoveId === skill.id;
            return (
              <div key={skill.id} className="sk-row panel">
                <div className="sk-main">
                  <div className="row">
                    <span className="sk-name">{skill.name}</span>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    {isCustom && (
                      <button
                        aria-label={removeArmed ? `Confirm removing ${skill.name}` : `Remove ${skill.name}`}
                        className={`btn sm ghost sk-delete${removeArmed ? " armed" : ""}`}
                        onClick={() => removeCustomSkill(skill.id)}
                        title={removeArmed ? "Confirm delete" : "Delete custom skill"}
                        type="button"
                      >
                        <Trash2 size={12} />
                        {removeArmed && "Confirm"}
                      </button>
                    )}
                  </div>
                  <div className="tiny muted sk-blurb">{skill.blurb}</div>
                  <div className="row tiny muted">
                    <span className="mono sk-pack">{skill.pack}</span>
                    {skill.packUrl ? (
                      <a
                        className="sk-src"
                        href={skill.packUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                      >
                        source <ExternalLink size={11} />
                      </a>
                    ) : (
                      <Badge tone="idle">Custom</Badge>
                    )}
                  </div>
                </div>
                <div className="sk-install">
                  <div className="row" style={{ flexWrap: "wrap" }}>
                    {holders.map((a) => (
                      <button
                        key={a.id}
                        className="sk-holder"
                        title={`Uninstall from ${a.name}`}
                        onClick={() =>
                          dispatch({ type: "toggleSkill", agentId: a.id, skill: skill.name })
                        }
                      >
                        <Avatar agent={a} size="sm" presence={false} />
                        <span className="tiny">{a.name.split(" ")[0]}</span>
                        <X size={11} className="sk-x" />
                      </button>
                    ))}
                    {holders.length === 0 && <span className="tiny muted">Not installed</span>}
                  </div>
                  <div className="row">
                    <select
                      className="sk-select"
                      value={installTarget[skill.name] ?? agents[0]?.id ?? ""}
                      onChange={(e) =>
                        setInstallTarget((m) => ({ ...m, [skill.name]: e.target.value }))
                      }
                    >
                      {agents.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                    <button className="btn sm primary" onClick={() => install(skill.name)}>
                      <Plus size={12} /> Install
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          {skills.length === 0 && (
            <Panel flush>
              <Empty icon={<Blocks size={22} />} title="No skills here" hint="Try another category." />
            </Panel>
          )}
        </div>
        <div className="sk-rail">
          <Panel title="Installed across the org" flush>
            <div className="sk-agents">
              {agents
                .filter((a) => a.skills.length > 0)
                .map((a) => (
                  <div key={a.id} className="sk-agent">
                    <div className="row">
                      <Avatar agent={a} size="sm" />
                      <div className="grow">
                        <div className="tiny" style={{ fontWeight: 600 }}>{a.name}</div>
                        <div className="tiny muted">{a.title}</div>
                      </div>
                      <span className="mono tiny muted">{a.skills.length}</span>
                    </div>
                    <div className="sk-chips">
                      {a.skills.map((sk) => (
                        <button
                          key={sk}
                          className="badge sk-chip"
                          title={
                            allSkills.some((r) => r.name === sk)
                              ? `Uninstall ${sk}`
                              : `${sk} (custom)`
                          }
                          onClick={() =>
                            dispatch({ type: "toggleSkill", agentId: a.id, skill: sk })
                          }
                        >
                          {sk}
                          <X size={10} className="sk-x" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </Panel>
        </div>
      </div>
      {adding && (
        <div className="sk-modal-scrim" onMouseDown={closeModal}>
          <form
            className="sk-modal panel"
            onMouseDown={(event) => event.stopPropagation()}
            onSubmit={submitCustomSkill}
          >
            <header className="panel-head">
              <h3>Add custom skill</h3>
              <span className="spacer" />
              <button className="btn sm ghost" onClick={closeModal} type="button" title="Close">
                <X size={13} />
              </button>
            </header>
            <div className="sk-modal-body">
              <label className="sk-field">
                <span>Name</span>
                <input
                  autoFocus
                  required
                  value={customName}
                  onChange={(event) => setCustomName(event.target.value)}
                  placeholder="Security Review"
                />
              </label>
              <label className="sk-field">
                <span>Category</span>
                <select
                  value={customCategory}
                  onChange={(event) => setCustomCategory(event.target.value as SkillCategory)}
                >
                  {CATEGORY_OPTIONS.map((category) => (
                    <option key={category} value={category}>
                      {CATEGORY_META[category].label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sk-field">
                <span>Blurb</span>
                <textarea
                  rows={3}
                  value={customBlurb}
                  onChange={(event) => setCustomBlurb(event.target.value)}
                  placeholder="Adds a focused operating habit or toolchain this agent can use."
                />
              </label>
              <div className="sk-modal-actions">
                <button className="btn ghost" onClick={closeModal} type="button">
                  Cancel
                </button>
                <button className="btn primary" disabled={!customName.trim()} type="submit">
                  Add skill
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
