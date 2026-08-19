import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import * as XLSX from "xlsx";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Clock3,
  Download,
  FileSpreadsheet,
  Filter,
  FolderOpen,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  MoreHorizontal,
  Plus,
  Search,
  ShieldCheck,
  KeyRound,
  Sun,
  Timer,
  Trash2,
  UploadCloud,
  UserCheck,
  UserX,
  Users,
  X
} from "lucide-react";
import "./styles.css";
const API = async (path, options = {}) => {
  const response = await fetch(path, { cache: "no-store", credentials: "same-origin", headers: { "Content-Type": "application/json", ...options.headers || {} }, ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "N\xE3o foi poss\xEDvel concluir a opera\xE7\xE3o.");
  return data;
};
const initials = (name) => name.split(" ").filter(Boolean).map((x) => x[0]).join("").slice(0, 2).toUpperCase();
const colors = ["#5b3df5", "#f03e74", "#00a8a8", "#f28c28", "#1687ff", "#8a3ffc"];
const PUBLIC_MODE = !window.location.pathname.startsWith("/admin");
function Logo({ large = false }) {
  return <img className={`logo ${large ? "large" : ""}`} src="/brand/logo.png" alt="Kronos" />;
}
function Avatar({ user, small = false }) {
  return <span className={`avatar ${small ? "small" : ""}`}>{initials(user?.name || "?")}</span>;
}
function Modal({ title, subtitle, onClose, children, wide = false }) {
  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><div className={`modal ${wide ? "wide" : ""}`}><header><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button" onClick={onClose}><X /></button></header>{children}</div></div>;
}
function Empty({ icon: Icon = ListChecks, title, text, action }) {
  return <div className="empty"><span><Icon /></span><h3>{title}</h3><p>{text}</p>{action}</div>;
}
function Login({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await API("/api/login", { method: "POST", body: JSON.stringify({ username, password }) });
      onLogin();
    } catch (e2) {
      setError(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return <main className="login-page"><section className="login-card">
    <div className="login-logo"><Logo large /><div><b>KRONOS</b><small>GESTÃO DE ATIVIDADES</small></div></div>
    <div className="login-copy"><h1>Bem-vindo ao Kronos</h1><p>Entre com suas credenciais para acessar o ambiente operacional.</p></div>
    <form onSubmit={submit}><label>Usuário<input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Digite seu usuário" /></label><label>Senha<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Digite sua senha" /></label>{error && <div className="form-error">{error}</div>}<button className="primary full" disabled={busy || !username || !password}>{busy ? "Entrando..." : "Entrar no Kronos"}<ArrowRight /></button></form>
  </section><div className="developer-credit">Desenvolvido por Matheus De Oliveira Ferreira Jamon</div></main>;
}
function OperatorAccess({ operators, onSelect }) {
  const [code, setCode] = useState(operators[0]?.publicCode || "");
  return <main className="public-access"><a className="admin-login-link" href="/admin">Login administrativo</a><section><Logo large /><span>ACESSO OPERACIONAL</span><h1>Kronos</h1><p>Selecione seu código de operador para acessar a visão geral e as atividades disponíveis.</p>{operators.length ? <><label>Código do operador<select value={code} onChange={(e) => setCode(e.target.value)}>{operators.map((o) => <option key={o.id} value={o.publicCode}>{o.publicCode}</option>)}</select></label><button className="primary full" disabled={!code} onClick={() => onSelect(code)}>Acessar sem senha <ArrowRight /></button></> : <div className="form-error">Nenhum operador técnico está ativo. Solicite o cadastro ao administrador.</div>}</section><div className="developer-credit">Desenvolvido por Matheus De Oliveira Ferreira Jamon</div></main>;
}
function Navbar({ page, setPage, data, theme, setTheme, onLogout, onOpen, publicMode = false }) {
  const [open, setOpen] = useState(false);
  const [showAlerts, setShowAlerts] = useState(false);
  const user = data.currentUser;
  const tabs = publicMode ? [["dashboard", LayoutDashboard, "Vis\xE3o geral"], ["indicators", BarChart3, "Indicadores"], ["activities", Activity, "Atividades"]] : user.role === "admin" ? [["dashboard", LayoutDashboard, "Vis\xE3o geral"], ["indicators", BarChart3, "Indicadores"], ["activities", ListChecks, "Atividades"], ["users", Users, "Usu\xE1rios"], ["password", KeyRound, "Minha senha"]] : [["workspace", ListChecks, "Meus casos"], ["activities", Activity, "Atividades"], ["password", KeyRound, "Minha senha"]];
  const notifications = useMemo(() => {
    const activityAlerts = data.activities.flatMap((a) => {
      const done = data.cases.filter((c) => c.activityId === a.id && c.completedAt && !c.pendencyAt).length, items = [];
      if (a.deadline) {
        const end = /* @__PURE__ */ new Date(`${a.deadline}T23:59:59`), days = Math.ceil((end - /* @__PURE__ */ new Date()) / 864e5);
        if (days < 0) items.push({ id: `late-${a.id}`, activity: a, type: "late", title: `${a.name} est\xE1 atrasada`, text: `Prazo encerrou h\xE1 ${Math.abs(days)} dia(s).` });
        else if (days <= 3) items.push({ id: `due-${a.id}`, activity: a, type: "due", title: `Prazo pr\xF3ximo: ${a.name}`, text: days === 0 ? "Entrega prevista para hoje." : `Faltam ${days} dia(s) para a entrega.` });
      }
      if (a.goal > 0 && done >= a.goal) items.push({ id: `goal-${a.id}`, activity: a, type: "goal", title: `Meta atingida: ${a.name}`, text: `${done} de ${a.goal} casos conclu\xEDdos.` });
      return items;
    });
    const caseAlerts = data.cases.filter((c) => c.deliveryDeadline && !c.completedAt && !c.pendencyAt).flatMap((c) => {
      const activity = data.activities.find((a) => a.id === c.activityId);
      if (!activity) return [];
      const days = Math.ceil((/* @__PURE__ */ new Date(`${c.deliveryDeadline}T23:59:59`) - /* @__PURE__ */ new Date()) / 864e5);
      if (days > 3) return [];
      const label = String(Object.values(c.data)[0] || c.id);
      return [{ id: `case-${c.id}`, activity, type: days < 0 ? "late" : "due", title: days < 0 ? `Entrega atrasada: ${label}` : `Entrega pr\xF3xima: ${label}`, text: days < 0 ? `Atrasada h\xE1 ${Math.abs(days)} dia(s) em ${activity.name}.` : days === 0 ? `Entrega prevista para hoje em ${activity.name}.` : `Faltam ${days} dia(s) em ${activity.name}.` }];
    });
    return [...activityAlerts, ...caseAlerts];
  }, [data.activities, data.cases]);
  return <><header className={`navbar ${publicMode ? "public-navbar" : ""}`}><button className="mobile-menu" onClick={() => setOpen(!open)}><Menu /></button><div className="nav-brand"><Logo /><div><b>KRONOS</b><small>GESTÃO OPERACIONAL</small></div></div><nav className={open ? "open" : ""}>{tabs.map(([id, Icon, label]) => <button key={id} className={page === id || page === "detail" && id === "activities" ? "active" : ""} onClick={() => {
    setPage(id);
    setOpen(false);
  }}><Icon />{label}</button>)}</nav><div className="nav-actions">{publicMode && <a className="admin-nav-login" href="/admin">Login</a>}<button className="icon-button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title="Alternar tema">{theme === "dark" ? <Sun /> : <Moon />}</button><div className="notification-wrap"><button className="icon-button bell" onClick={() => setShowAlerts(!showAlerts)} title="Notificações"><Bell />{notifications.length > 0 && <span>{notifications.length}</span>}</button>{showAlerts && <div className="notifications"><header><div><b>Notificações</b><small>Prazos e metas das atividades</small></div><button onClick={() => setShowAlerts(false)}><X /></button></header>{notifications.length ? notifications.map((n) => <button className={n.type} key={n.id} onClick={() => {
    onOpen(n.activity.id);
    setShowAlerts(false);
  }}><i>{n.type === "goal" ? <CheckCircle2 /> : <Clock3 />}</i><span><b>{n.title}</b><small>{n.text}</small></span><ArrowRight /></button>) : <Empty icon={Bell} title="Tudo em dia" text="Nenhum prazo ou meta requer atenção." />}</div>}</div><div className="nav-user"><Avatar user={user} /><div><b>{user.name}</b><small>{user.role === "admin" ? `Administrador \xB7 ${user.adminTitle === "coordenador" ? "Coordenador" : "Analista"}` : "T\xE9cnico"}</small></div></div><button className="icon-button logout" onClick={onLogout} title="Sair"><LogOut /></button></div></header></>;
}
function PageHead({ eyebrow, title, text, action }) {
  return <div className="page-head"><div><span>{eyebrow}</span><h1>{title}</h1><p>{text}</p></div>{action}</div>;
}
function Metric({ Icon, label, value, detail, tone }) {
  return <article className={`metric ${tone}`}><span><Icon /></span><div><small>{label}</small><b>{value}</b><p>{detail}</p></div></article>;
}
function Dashboard({ data, onNew, onOpen }) {
  const { activities, cases, users } = data;
  const done = cases.filter((c) => c.completedAt && !c.pendencyAt), pending = cases.filter((c) => !c.completedAt && !c.pendencyAt);
  return <div className="page"><PageHead eyebrow="PAINEL GERENCIAL" title="Visão geral" text="Situação atual das atividades e da equipe." action={data.currentUser.role === "admin" ? <button className="primary" onClick={onNew}><Plus />Nova atividade</button> : null} /><div className="metrics"><Metric Icon={ListChecks} label="Atividades ativas" value={activities.length} detail="fluxos em acompanhamento" tone="violet" /><Metric Icon={CircleDot} label="Casos pendentes" value={pending.length} detail="aguardando conclusão" tone="orange" /><Metric Icon={CheckCircle2} label="Casos concluídos" value={done.length} detail="finalizados até o momento" tone="cyan" /><Metric Icon={UserCheck} label="Equipe online" value={users.filter((u) => u.online && u.role === "user").length} detail={`${users.filter((u) => u.role === "user" && u.active).length} t\xE9cnicos ativos`} tone="pink" /></div><h2 className="section-heading">Montante por atividade</h2>{activities.length ? <div className="balance-grid">{activities.map((a) => {
    const list = cases.filter((c) => c.activityId === a.id && !c.pendencyAt), finished = list.filter((c) => c.completedAt).length, open = list.length - finished;
    return <button key={a.id} onClick={() => onOpen(a.id)}><header><i style={{ background: a.color }}>{initials(a.name)}</i><span><b>{a.name}</b><small>{a.audience === "technicians" ? "Equipe t\xE9cnica" : "Atividade pr\xF3pria"}</small></span><ArrowRight /></header><div><span className="pending"><small>PENDENTES</small><b>{open}</b></span><span className="finished"><small>CONCLUÍDOS</small><b>{finished}</b></span></div><footer><span><i style={{ width: `${list.length ? Math.round(finished / list.length * 100) : 0}%`, background: a.color }} /></span><small>{list.length ? Math.round(finished / list.length * 100) : 0}% concluído</small></footer></button>;
  })}</div> : <section className="panel"><Empty title="Nenhuma atividade criada" text="Crie a primeira atividade para começar." action={data.currentUser.role === "admin" ? <button className="primary" onClick={onNew}><Plus />Criar atividade</button> : null} /></section>}<div className="dashboard-grid spaced"><section className="panel"><div className="panel-title"><div><h2>Casos concluídos recentemente</h2><p>Últimas entregas registradas</p></div><CheckCircle2 /></div>{done.length ? <table><thead><tr><th>CASO</th><th>ATIVIDADE</th><th>RESPONSÁVEL</th></tr></thead><tbody>{done.slice(0, 6).map((c) => <tr key={c.id}><td><b>{String(Object.values(c.data)[0] || c.id)}</b></td><td>{activities.find((a) => a.id === c.activityId)?.name}</td><td>{users.find((u) => u.id === c.ownerId)?.name || "\u2014"}</td></tr>)}</tbody></table> : <Empty icon={CheckCircle2} title="Nenhuma conclusão" text="As entregas concluídas aparecerão aqui." />}</section><section className="panel"><div className="panel-title"><div><h2>Equipe técnica</h2><p>Disponibilidade atual</p></div><Users /></div><div className="team-list">{users.filter((u) => u.role === "user").map((u) => <div key={u.id}><div className="avatar-wrap"><Avatar user={u} /><i className={u.online ? "online" : ""} /></div><span><b>{u.name}</b><small>{u.active ? u.online ? "Online agora" : "Offline" : "Desativado"}</small></span><em>{cases.filter((c) => c.ownerId === u.id && !c.completedAt && !c.pendencyAt).length} casos</em></div>)}</div></section></div></div>;
}
function LineChart({ series, color = "var(--primary)" }) {
  const width = 760, height = 245, left = 42, right = 18, top = 24, bottom = 42, max = Math.max(1, ...series.map((x) => x.value)), plotW = width - left - right, plotH = height - top - bottom, point = (d, i) => ({ x: left + (series.length === 1 ? plotW / 2 : i * plotW / (series.length - 1)), y: top + plotH - d.value / max * plotH, ...d }), points = series.map(point);
  return <div className="line-chart"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Produção por dia">{[0, 0.25, 0.5, 0.75, 1].map((p, i) => <g key={i}><line x1={left} x2={width - right} y1={top + plotH * p} y2={top + plotH * p} className="chart-grid" /><text x={left - 9} y={top + plotH * p + 3} textAnchor="end" className="chart-y">{Math.round(max * (1 - p))}</text></g>)}{points.length > 1 && <polyline points={points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}{points.map((p, i) => <g key={p.key}><circle cx={p.x} cy={p.y} r="5" fill={color} className="chart-point"><title>{p.label}: {p.value} concluídos</title></circle>{(series.length <= 10 || i % Math.ceil(series.length / 8) === 0 || i === series.length - 1) && <text x={p.x} y={height - 14} textAnchor="middle" className="chart-x">{p.label}</text>}<text x={p.x} y={p.y - 11} textAnchor="middle" className="chart-value">{p.value}</text></g>)}</svg></div>;
}
function Indicators({ data, onOpen }) {
  const [selected, setSelected] = useState("general");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [userId, setUserId] = useState("");
  const dateKey = (d) => new Date(d).toLocaleDateString("sv-SE");
  const inPeriod = (value) => {
    if (!value) return false;
    const key = dateKey(value);
    return (!startDate || key >= startDate) && (!endDate || key <= endDate);
  };
  const userCases = data.cases.filter((c) => !c.pendencyAt && (!userId || c.ownerId === userId));
  const filteredCases = userCases.filter((c) => inPeriod(c.completedAt || c.createdAt));
  const chartDays = useMemo(() => {
    let end = endDate ? /* @__PURE__ */ new Date(`${endDate}T12:00`) : /* @__PURE__ */ new Date();
    end.setHours(12, 0, 0, 0);
    let start = startDate ? /* @__PURE__ */ new Date(`${startDate}T12:00`) : new Date(end);
    if (!startDate) start.setDate(end.getDate() - 6);
    const diff = Math.max(0, Math.round((end - start) / 864e5));
    if (diff > 30) start = new Date(end.getTime() - 30 * 864e5);
    const out = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) out.push({ key: dateKey(d), label: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) });
    return out;
  }, [startDate, endDate]);
  const dailyFor = (cases) => chartDays.map((d) => ({ ...d, value: cases.filter((c) => c.completedAt && dateKey(c.completedAt) === d.key).length }));
  const total = filteredCases.length, done = filteredCases.filter((c) => c.completedAt).length, pending = total - done, rate = total ? Math.round(done / total * 100) : 0;
  const upcoming = userCases.filter((c) => c.deliveryDeadline && !c.completedAt && (!startDate || c.deliveryDeadline >= startDate) && (!endDate || c.deliveryDeadline <= endDate)).sort((a, b) => a.deliveryDeadline.localeCompare(b.deliveryDeadline)).slice(0, 8);
  const activity = data.activities.find((a) => a.id === selected);
  const activityCases = activity ? filteredCases.filter((c) => c.activityId === activity.id) : [];
  const activityDone = activityCases.filter((c) => c.completedAt).length, activityPending = activityCases.length - activityDone, activityRate = activityCases.length ? Math.round(activityDone / activityCases.length * 100) : 0;
  const daily = dailyFor(activity ? activityCases : filteredCases);
  const clearFilters = () => {
    setStartDate("");
    setEndDate("");
    setUserId("");
  };
  return <div className="page"><PageHead eyebrow="GESTÃO DE RESULTADOS" title="Indicadores" text="Produção, prazos, metas e desempenho detalhado." /><div className="indicator-tabs"><button className={selected === "general" ? "active" : ""} onClick={() => setSelected("general")}><BarChart3 />Geral</button>{data.activities.map((a) => <button key={a.id} className={selected === a.id ? "active" : ""} onClick={() => setSelected(a.id)}><i style={{ background: a.color }} />{a.name}</button>)}</div><div className="indicator-filters"><div><label>Data inicial<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label><label>Data final<input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} /></label><label>Responsável<select value={userId} onChange={(e) => setUserId(e.target.value)}><option value="">Todos os usuários</option>{data.users.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label></div>{(startDate || endDate || userId) && <button className="secondary" onClick={clearFilters}><X />Limpar filtros</button>}</div>{selected === "general" ? <><div className="metrics"><Metric Icon={Activity} label="Produção no período" value={done} detail="casos concluídos" tone="violet" /><Metric Icon={CircleDot} label="Montante pendente" value={pending} detail="casos do período em aberto" tone="orange" /><Metric Icon={CheckCircle2} label="Taxa de conclusão" value={`${rate}%`} detail={`${done} de ${total} casos`} tone="cyan" /><Metric Icon={ListChecks} label="Atividades analisadas" value={new Set(filteredCases.map((c) => c.activityId)).size} detail="com casos no filtro" tone="pink" /></div><div className="analytics-grid"><section className="panel production-panel"><div className="panel-title"><div><h2>Produção por dia</h2><p>Casos concluídos no período selecionado</p></div><Activity /></div><LineChart series={daily} /></section><section className="panel deadline-panel"><div className="panel-title"><div><h2>Próximos prazos</h2><p>Entregas individuais conforme os filtros</p></div><Clock3 /></div>{upcoming.length ? <div className="deadline-list">{upcoming.map((c) => {
    const a = data.activities.find((x) => x.id === c.activityId), daysLeft = Math.ceil((/* @__PURE__ */ new Date(`${c.deliveryDeadline}T23:59:59`) - /* @__PURE__ */ new Date()) / 864e5);
    return <button key={c.id} onClick={() => onOpen(c.activityId)} className={daysLeft < 0 ? "late" : daysLeft <= 3 ? "soon" : ""}><i /><span><b>{String(Object.values(c.data)[0] || c.id)}</b><small>{a?.name} · {data.users.find((u) => u.id === c.ownerId)?.name || "Sem respons\xE1vel"}</small></span><em>{daysLeft < 0 ? `${Math.abs(daysLeft)}d atrasado` : daysLeft === 0 ? "Hoje" : `${daysLeft} dias`}</em></button>;
  })}</div> : <Empty icon={Clock3} title="Sem prazos no filtro" text="Nenhuma entrega corresponde ao período e responsável selecionados." />}</section></div><section className="panel indicator-table"><div className="panel-title"><div><h2>Desempenho por atividade</h2><p>Comparativo conforme os filtros aplicados</p></div></div>{data.activities.length ? <table><thead><tr><th>ATIVIDADE</th><th>DESTINO</th><th>PENDENTES</th><th>CONCLUÍDOS</th><th>META</th><th>PROGRESSO</th><th>PRAZO</th></tr></thead><tbody>{data.activities.map((a) => {
    const list = filteredCases.filter((c) => c.activityId === a.id), finished = list.filter((c) => c.completedAt).length, open = list.length - finished, progress = a.goal ? Math.min(100, Math.round(finished / a.goal * 100)) : list.length ? Math.round(finished / list.length * 100) : 0;
    return <tr key={a.id} onClick={() => setSelected(a.id)}><td><b>{a.name}</b></td><td><span className={`audience ${a.audience}`}>{a.audience === "technicians" ? "Equipe t\xE9cnica" : "Pr\xF3pria"}</span></td><td><b className="pending-text">{open}</b></td><td><b className="finished-text">{finished}</b></td><td>{a.goal || "\u2014"}</td><td><div className="indicator-progress"><span><i style={{ width: `${progress}%`, background: a.color }} /></span><b>{progress}%</b></div></td><td>{a.deadline ? (/* @__PURE__ */ new Date(`${a.deadline}T12:00`)).toLocaleDateString("pt-BR") : "\u2014"}</td></tr>;
  })}</tbody></table> : <Empty icon={Activity} title="Sem indicadores" text="Crie atividades e importe casos para gerar indicadores." />}</section></> : activity ? <><div className="activity-indicator-head"><div className="completion-ring" style={{ "--completion": `${activityRate * 3.6}deg`, "--ring-color": activity.color }}><span><b>{activityRate}%</b><small>concluído</small></span></div><div className="metrics activity-indicator-metrics"><Metric Icon={ListChecks} label="Total no filtro" value={activityCases.length} detail="casos analisados" tone="violet" /><Metric Icon={CircleDot} label="Pendentes" value={activityPending} detail="casos em aberto" tone="orange" /><Metric Icon={CheckCircle2} label="Concluídos" value={activityDone} detail="casos entregues" tone="cyan" /><Metric Icon={Activity} label="Em andamento" value={activityCases.filter((c) => c.ownerId && !c.completedAt).length} detail="com responsável" tone="pink" /></div></div><div className="analytics-grid"><section className="panel production-panel"><div className="panel-title"><div><h2>Produção diária</h2><p>{activity.name} · período selecionado</p></div></div><LineChart series={daily} color={activity.color} /></section><section className="panel stage-panel"><div className="panel-title"><div><h2>Distribuição por etapa</h2><p>Situação dos casos filtrados</p></div></div><div className="stage-distribution">{activity.stages.map((stage, i) => {
    const count = activityCases.filter((c) => c.stage === i).length, p = activityCases.length ? Math.round(count / activityCases.length * 100) : 0;
    return <div key={stage}><span><b>{stage}</b><small>{count} casos · {p}%</small></span><em><i style={{ width: `${p}%`, background: activity.color }} /></em></div>;
  })}</div></section></div><section className="panel activity-data"><div className="panel-title"><div><h2>Dados da atividade</h2><p>Resultados por responsável no período</p></div><button className="text-link" onClick={() => onOpen(activity.id)}>Abrir atividade <ArrowRight /></button></div><div className="activity-data-grid"><div><small>META GERAL</small><b>{activity.goal || "N\xE3o definida"}</b><span>{activity.goal ? `${Math.min(100, Math.round(activityDone / activity.goal * 100))}% no filtro` : "Configure na atividade"}</span></div><div><small>PRAZO GERAL</small><b>{activity.deadline ? (/* @__PURE__ */ new Date(`${activity.deadline}T12:00`)).toLocaleDateString("pt-BR") : "N\xE3o definido"}</b><span>{activity.deadline ? "Data de entrega" : "Sem prazo geral"}</span></div><div><small>DISPONÍVEIS</small><b>{activityCases.filter((c) => !c.ownerId).length}</b><span>sem responsável</span></div></div><table><thead><tr><th>RESPONSÁVEL</th><th>EM ANDAMENTO</th><th>CONCLUÍDOS</th><th>PARTICIPAÇÃO</th></tr></thead><tbody>{data.users.filter((u) => u.role === "user").map((u) => {
    const userDone = activityCases.filter((c) => c.ownerId === u.id && c.completedAt).length;
    return <tr key={u.id}><td><span className="owner"><Avatar user={u} /><b>{u.name}</b></span></td><td>{activityCases.filter((c) => c.ownerId === u.id && !c.completedAt).length}</td><td><b>{userDone}</b></td><td>{activityDone ? Math.round(userDone / activityDone * 100) : 0}%</td></tr>;
  })}</tbody></table></section></> : <Empty title="Atividade não encontrada" text="Selecione outra aba." />}</div>;
}
function NewActivity({ activity, onClose, onSave }) {
  const [name, setName] = useState(activity?.name || "");
  const [description, setDescription] = useState(activity?.description || "");
  const [stages, setStages] = useState(activity?.stages || ["Entrada", "Em tratamento", "Conclu\xEDdo"]);
  const [next, setNext] = useState("");
  const [color, setColor] = useState(activity?.color || colors[0]);
  const [deadline, setDeadline] = useState(activity?.deadline || "");
  const [goal, setGoal] = useState(activity?.goal || 0);
  const [audience, setAudience] = useState(activity?.audience || "technicians");
  const [imageFiles, setImageFiles] = useState([]);
  return <Modal title={activity ? "Editar atividade" : "Nova atividade"} subtitle="Configure fluxo, prazo e meta de entrega." onClose={onClose}><div className="modal-body"><label>Nome<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da atividade" /></label><label>Descrição<textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Objetivo e orientações" /></label><label>Destino da atividade<select value={audience} onChange={(e) => setAudience(e.target.value)}><option value="technicians">Equipe técnica — técnicos assumem os casos</option><option value="self">Minha atividade — somente para mim</option></select><small>{audience === "technicians" ? "Todos os t\xE9cnicos ativos poder\xE3o visualizar e assumir casos." : "A atividade ficar\xE1 reservada ao administrador respons\xE1vel."}</small></label><div className="form-grid"><label>Prazo de entrega<input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label><label>Meta de casos concluídos<input type="number" min="0" value={goal} onChange={(e) => setGoal(Number(e.target.value))} placeholder="Ex.: 100" /></label></div><label>Cor da atividade</label><div className="colors">{colors.map((c) => <button type="button" className={color === c ? "selected" : ""} style={{ background: c }} onClick={() => setColor(c)} key={c} />)}</div><label>Pasta de arquivos <small>Opcional. Selecione uma pasta com imagens, arquivos PDF, HTML ou HTM.</small><input className="folder-input" type="file" accept="image/*,.pdf,.html,.htm" multiple webkitdirectory="true" onChange={(e) => setImageFiles(Array.from(e.target.files))} />{imageFiles.length > 0 && <span className="folder-selected"><FolderOpen />{imageFiles.length} arquivos selecionados</span>}</label><div className="auto-import-hint"><FolderOpen /><span><b>Importação automática por pasta</b><small>Ao criar a atividade, o Kronos gera uma pasta com o nome dela para receber arquivos XLSX.</small></span></div><label>Etapas do fluxo <small>Mínimo de duas etapas.</small></label><div className="stages">{stages.map((st, i) => <div key={i}><i>{i + 1}</i><b>{st}</b><button type="button" onClick={() => setStages(stages.filter((_, x) => x !== i))}><X /></button></div>)}</div><div className="add-row"><input value={next} onChange={(e) => setNext(e.target.value)} placeholder="Nova etapa" /><button className="secondary" type="button" onClick={() => {
    if (next.trim()) {
      setStages([...stages, next.trim()]);
      setNext("");
    }
  }}><Plus />Adicionar</button></div></div><footer className="modal-foot"><button className="secondary" onClick={onClose}>Cancelar</button><button className="primary" disabled={!name || stages.length < 2} onClick={() => onSave({ name, description, stages, color, deadline, goal, audience, imageFiles })}>{activity ? "Salvar altera\xE7\xF5es" : "Criar atividade"}</button></footer></Modal>;
}
function Activities({ data, onNew, onOpen }) {
  const [query, setQuery] = useState("");
  const admin = data.currentUser.role === "admin";
  const [scope, setScope] = useState(admin ? "mine" : "technical");
  const base = admin ? scope === "mine" ? data.activities.filter((a) => a.createdBy === data.currentUser.id) : data.activities.filter((a) => a.createdBy !== data.currentUser.id) : data.activities.filter((a) => a.audience === "technicians");
  const visible = base.filter((a) => a.name.toLowerCase().includes(query.toLowerCase()));
  const title = admin ? scope === "mine" ? "Minhas atividades" : "Compartilhadas comigo" : "Atividades dispon\xEDveis";
  return <div className="page"><PageHead eyebrow="ESPAÇO DE ATIVIDADES" title={title} text={admin ? scope === "mine" ? "Crie e gerencie os seus pr\xF3prios fluxos de trabalho." : "Atividades disponibilizadas pela hierarquia da equipe." : data.currentUser.role === "viewer" ? "Consulte os casos e o andamento das atividades." : "Assuma e conclua casos destinados \xE0 equipe t\xE9cnica."} action={admin ? <button className="primary" onClick={onNew}><Plus />Nova atividade</button> : null} />{admin && <div className="scope-tabs"><button className={scope === "mine" ? "active" : ""} onClick={() => setScope("mine")}><ListChecks />Minhas atividades <span>{data.activities.filter((a) => a.createdBy === data.currentUser.id).length}</span></button><button className={scope === "team" ? "active" : ""} onClick={() => setScope("team")}><Users />Compartilhadas comigo <span>{data.activities.filter((a) => a.createdBy !== data.currentUser.id).length}</span></button></div>}<div className="toolbar"><div className="search"><Search /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar atividade..." /></div></div>{visible.length ? <div className="activity-cards">{visible.map((a) => {
    const cs = data.cases.filter((c) => c.activityId === a.id && !c.pendencyAt), done = cs.filter((c) => c.completedAt).length, creator = data.users.find((u) => u.id === a.createdBy);
    return <article key={a.id} onClick={() => onOpen(a.id)}><header><i style={{ background: a.color }}>{initials(a.name)}</i><span><CircleDot />Ativa</span><MoreHorizontal /></header><div className={`audience-banner ${a.audience}`}>{a.audience === "technicians" ? <><Users />Equipe técnica</> : <><UserCheck />Atividade própria</>}</div><h2>{a.name}</h2><p>{a.description || "Sem descri\xE7\xE3o"}</p>{creator && <div className="created-by">Criada por <b>{creator.name}</b>{creator.adminTitle && ` \xB7 ${creator.adminTitle}`}</div>}<div className="flow-mini">{a.stages.map((st, i) => <React.Fragment key={i}><i style={{ borderColor: a.color, color: i === 0 ? a.color : "" }}>{i + 1}</i>{i < a.stages.length - 1 && <span />}</React.Fragment>)}</div><div className="card-numbers"><span><b>{cs.length - done}</b><small>Pendentes</small></span><span><b>{cs.filter((c) => c.ownerId && !c.completedAt).length}</b><small>Em andamento</small></span><span><b>{done}</b><small>Concluídos</small></span></div><button>Ver atividade <ArrowRight /></button></article>;
  })}</div> : <section className="panel"><Empty title={admin ? "Nenhuma atividade encontrada" : "Nenhuma atividade dispon\xEDvel"} text={admin ? "Crie uma atividade e defina se ela ser\xE1 pr\xF3pria ou da equipe t\xE9cnica." : "Aguarde um administrador disponibilizar uma atividade para a equipe."} action={admin ? <button className="primary" onClick={onNew}><Plus />Criar atividade</button> : null} /></section>}</div>;
}
function ImportModal({ activity, onClose, onImport }) {
  const ref = useRef();
  const [rows, setRows] = useState([]);
  const [columns, setColumns] = useState([]);
  const [file, setFile] = useState("");
  const [defaultDeadline, setDefaultDeadline] = useState("");
  const parse = async (f) => {
    const wb = XLSX.read(await f.arrayBuffer());
    const json = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
    setRows(json);
    setColumns(json.length ? Object.keys(json[0]) : []);
    setFile(f.name);
  };
  return <Modal wide title="Importar casos" subtitle={activity.name} onClose={onClose}><div className="modal-body"><label>Prazo padrão das entregas <small>Opcional. Poderá ser alterado individualmente depois.</small><input type="date" value={defaultDeadline} onChange={(e) => setDefaultDeadline(e.target.value)} /></label>{!rows.length ? <div className="dropzone" onClick={() => ref.current.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
    e.preventDefault();
    parse(e.dataTransfer.files[0]);
  }}><input hidden ref={ref} type="file" accept=".xlsx,.xls,.csv" onChange={(e) => parse(e.target.files[0])} /><span><UploadCloud /></span><h3>Selecione ou arraste uma planilha</h3><p>XLSX, XLS ou CSV · até 10 MB</p></div> : <><div className="file-ok"><FileSpreadsheet /><div><b>{file}</b><small>{rows.length} linhas · {columns.length} colunas</small></div><CheckCircle2 /></div><h4>Colunas detectadas automaticamente</h4><div className="chips">{columns.map((c) => <span key={c}>{c}</span>)}</div><div className="preview"><table><thead><tr>{columns.slice(0, 5).map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{rows.slice(0, 3).map((r, i) => <tr key={i}>{columns.slice(0, 5).map((c) => <td key={c}>{String(r[c])}</td>)}</tr>)}</tbody></table></div></>}</div><footer className="modal-foot"><button className="secondary" onClick={onClose}>Cancelar</button><button className="primary" disabled={!rows.length} onClick={() => onImport(columns, rows, defaultDeadline)}><UploadCloud />Importar {rows.length || ""} casos</button></footer></Modal>;
}
function CaseNoteModal({ caseItem, onClose, onSave }) {
  const [issueNote, setIssueNote] = useState(caseItem.issueNote || "");
  const [fieldNoteNumber, setFieldNoteNumber] = useState(caseItem.fieldNoteNumber || "");
  const days = caseItem.fieldStartedAt ? Math.max(0, Math.floor((Date.now() - new Date(caseItem.fieldStartedAt)) / 864e5)) : null;
  return <Modal title="Registro do caso" subtitle={String(Object.values(caseItem.data)[0] || caseItem.id)} onClose={onClose}><div className="modal-body"><label>Observação ou problema<textarea value={issueNote} onChange={(e) => setIssueNote(e.target.value)} placeholder="Descreva problemas, pendências ou informações importantes deste caso." /></label><label>Levantamento em campo — número da nota<input value={fieldNoteNumber} onChange={(e) => setFieldNoteNumber(e.target.value)} placeholder="Informe o número da nota" /><small>Ao informar uma nota, a contagem de dias começa automaticamente.</small></label>{caseItem.fieldNoteNumber && <div className="field-counter"><Timer /><span><b>{caseItem.fieldNoteNumber}</b><small>Em levantamento há {days} dia(s)</small></span></div>}</div><footer className="modal-foot"><button className="secondary" onClick={onClose}>Cancelar</button><button className="primary" onClick={() => onSave({ issueNote, fieldNoteNumber })}>Salvar registro</button></footer></Modal>;
}
function FilesModal({ activity, operatorCode, onClose }) {
  const [files, setFiles] = useState([]);
  const [selected, setSelected] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const url = PUBLIC_MODE ? `/api/public/activities/${activity.id}/files?code=${encodeURIComponent(operatorCode)}` : `/api/activities/${activity.id}/files`;
    API(url).then((r) => setFiles(r.files)).finally(() => setLoading(false));
  }, [activity.id, operatorCode]);
  const visible = files.filter((f) => f.name.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id) => setSelected((v) => v.includes(id) ? v.filter((x) => x !== id) : [...v, id]);
  const selectVisible = (checked) => {
    const ids = visible.map((f) => f.id);
    setSelected((v) => checked ? [.../* @__PURE__ */ new Set([...v, ...ids])] : v.filter((id) => !ids.includes(id)));
  };
  const download = () => {
    const base = PUBLIC_MODE ? `/api/public/activities/${activity.id}/files/download?code=${encodeURIComponent(operatorCode)}` : `/api/activities/${activity.id}/files/download?`;
    const join = base.includes("?") ? "&" : "?";
    window.location.href = `${base}${join}ids=${selected.join(",")}`;
  };
  const downloadOne = (file) => {
    window.location.href = `/api/activities/${activity.id}/files/${file.id}/download`;
  };
  return <Modal wide title="Pasta de arquivos" subtitle={activity.name} onClose={onClose}><div className="modal-body">{loading ? <div className="files-loading">Carregando arquivos...</div> : files.length ? <><div className="files-search"><Search /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar arquivo por nome..." /><span>{visible.length} encontrado(s)</span></div><div className="files-toolbar"><label><input type="checkbox" checked={visible.length > 0 && visible.every((f) => selected.includes(f.id))} onChange={(e) => selectVisible(e.target.checked)} /> Selecionar resultados</label><span>{selected.length} selecionado(s) para ZIP</span></div>{visible.length ? <div className="file-library">{visible.map((f) => <div key={f.id} className={`file-item ${selected.includes(f.id) ? "selected" : ""}`} role="button" tabIndex="0" title="Clique para baixar este arquivo" onClick={() => downloadOne(f)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && downloadOne(f)}><input type="checkbox" checked={selected.includes(f.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(f.id)} title="Selecionar para download em ZIP" /><span><FolderOpen /></span><div><b>{f.name}</b><small>{(f.size / 1024).toFixed(1)} KB · clique para baixar</small></div><Download /></div>)}</div> : <div className="files-no-results"><Search /><b>Nenhum arquivo encontrado</b><span>Tente buscar por outro nome ou extensão.</span></div>}</> : <Empty icon={FolderOpen} title="Pasta vazia" text="O administrador ainda não adicionou arquivos a esta atividade." />}</div><footer className="modal-foot"><button className="secondary" onClick={onClose}>Fechar</button><button className="primary" disabled={!selected.length} onClick={download}><Download />Baixar selecionados em ZIP</button></footer></Modal>;
}
function AuxiliarySpreadsheetModal({ activity, operatorCode, onClose }) {
  const [files, setFiles] = useState([]), [selectedFile, setSelectedFile] = useState(""), [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState("");
  const base = PUBLIC_MODE ? `/api/public/activities/${activity.id}/auxiliary-spreadsheets` : `/api/activities/${activity.id}/auxiliary-spreadsheets`;
  const auth = PUBLIC_MODE ? `code=${encodeURIComponent(operatorCode)}` : "";
  const endpoint = (suffix = "", params = "") => `${base}${suffix}?${[auth, params].filter(Boolean).join("&")}`;
  useEffect(() => {
    API(endpoint()).then((result) => { setFiles(result.files); if (result.files.length) setSelectedFile(result.files[0].name); }).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [activity.id, operatorCode]);
  const showPreview = async (file = selectedFile, sheet = "") => {
    if (!file) return;
    setLoading(true); setError("");
    try {
      setPreview(await API(endpoint("/preview", `file=${encodeURIComponent(file)}${sheet ? `&sheet=${encodeURIComponent(sheet)}` : ""}`)));
      setSelectedFile(file);
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  };
  const download = (file = selectedFile) => { window.location.href = endpoint("/download", `file=${encodeURIComponent(file)}`); };
  const columnCount = preview?.rows.reduce((maximum, row) => Math.max(maximum, row.length), 0) || 0;
  return <Modal wide title="Planilhas auxiliares" subtitle={activity.name} onClose={onClose}><div className="modal-body auxiliary-sheet-body">{error && <div className="form-error">{error}</div>}{loading && !files.length ? <div className="files-loading">Carregando planilhas...</div> : files.length ? <><div className="auxiliary-file-list">{files.map((file) => <button key={file.name} className={selectedFile === file.name ? "active" : ""} onClick={() => showPreview(file.name)}><FileSpreadsheet /><span><b>{file.name}</b><small>{(file.size / 1024).toFixed(1)} KB</small></span><span className="secondary" onClick={(e) => { e.stopPropagation(); download(file.name); }}><Download />Baixar</span></button>)}</div>{preview && <div className="sheet-preview"><header><div><b>{preview.file}</b><small>Pré-visualização de até 100 linhas e 30 colunas</small></div>{preview.sheets.length > 1 && <select value={preview.sheet} onChange={(e) => showPreview(preview.file, e.target.value)}>{preview.sheets.map((sheet) => <option key={sheet}>{sheet}</option>)}</select>}</header><div className="sheet-preview-scroll"><table><tbody>{preview.rows.map((row, rowIndex) => <tr key={rowIndex}>{Array.from({ length: columnCount }, (_, columnIndex) => rowIndex === 0 ? <th key={columnIndex}>{String(row[columnIndex] ?? "")}</th> : <td key={columnIndex}>{String(row[columnIndex] ?? "")}</td>)}</tr>)}</tbody></table></div>{(preview.truncatedRows || preview.truncatedColumns) && <small className="preview-limit">A visualização foi resumida. Baixe a planilha para consultar todos os dados.</small>}</div>}</> : <Empty icon={FileSpreadsheet} title="Nenhuma planilha auxiliar" text="Adicione um arquivo XLSX ou XLSM na pasta desta atividade." />}</div><footer className="modal-foot"><button className="secondary" onClick={onClose}>Fechar</button><button className="primary" disabled={!selectedFile} onClick={() => download()}><Download />Baixar planilha</button></footer></Modal>;
}
function ActivityDetail({ data, activity, onBack, onImport, onEdit, onDelete, onAction, onDeadline, onNote, onFiles, onBulkClaim, onBulkCorrect }) {
  const [tab, setTab] = useState("pending");
  const [query, setQuery] = useState("");
  const [columnFilters, setColumnFilters] = useState([{ id: 1, column: "", value: "" }]);
  const [ownerFilter, setOwnerFilter] = useState("");
  const [casePage, setCasePage] = useState(1);
  const [selectedCaseIds, setSelectedCaseIds] = useState([]);
  const [showCorrection, setShowCorrection] = useState(false);
  const [showSpreadsheet, setShowSpreadsheet] = useState(false);
  const [correctionColumn, setCorrectionColumn] = useState(activity.columns[0] || "");
  const [correctionValue, setCorrectionValue] = useState("");
  const all = data.cases.filter((c) => c.activityId === activity.id), pendencies = all.filter((c) => c.pendencyAt), operational = all.filter((c) => !c.pendencyAt), done = operational.filter((c) => c.completedAt).length, running = operational.filter((c) => c.ownerId && !c.completedAt).length, available = operational.filter((c) => !c.ownerId).length, progress = activity.goal ? Math.min(100, Math.round(done / activity.goal * 100)) : 0;
  const activeColumnFilters = columnFilters.filter((filter) => filter.column && filter.value.trim());
  const filteredCases = all.filter((c) => tab === "pendencies" ? !!c.pendencyAt : !c.pendencyAt && (tab === "pending" ? !c.completedAt : tab === "free" ? !c.ownerId && !c.completedAt : tab === "mine" ? c.ownerId === data.currentUser.id && !c.completedAt : tab === "done" ? !!c.completedAt : tab === "issues" ? !!c.issueNote && !c.completedAt : true)).filter((c) => !query || Object.values(c.data).some((v) => String(v).toLowerCase().includes(query.toLowerCase()))).filter((c) => activeColumnFilters.every((filter) => String(c.data[filter.column] ?? "").toLowerCase().includes(filter.value.trim().toLowerCase()))).filter((c) => !ownerFilter || (ownerFilter === "unassigned" ? !c.ownerId : c.ownerId === ownerFilter));
  const pageSize = 50, totalPages = Math.max(1, Math.ceil(filteredCases.length / pageSize)), currentPage = Math.min(casePage, totalPages), cs = filteredCases.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  useEffect(() => {
    setCasePage(1);
    setSelectedCaseIds([]);
  }, [tab, query, columnFilters, ownerFilter, activity.id]);
  const updateColumnFilter = (id, field, value) => setColumnFilters((filters) => filters.map((filter) => filter.id === id ? { ...filter, [field]: value } : filter));
  const addColumnFilter = () => setColumnFilters((filters) => [...filters, { id: Date.now(), column: "", value: "" }]);
  const removeColumnFilter = (id) => setColumnFilters((filters) => filters.length === 1 ? [{ id: Date.now(), column: "", value: "" }] : filters.filter((filter) => filter.id !== id));
  const clearColumnFilters = () => setColumnFilters([{ id: Date.now(), column: "", value: "" }]);
  const canManage = data.currentUser.role === "admin";
  const readOnly = data.currentUser.role === "viewer";
  const allFilteredSelected = filteredCases.length > 0 && filteredCases.every((c) => selectedCaseIds.includes(c.id));
  const toggleCase = (id) => setSelectedCaseIds((v) => v.includes(id) ? v.filter((x) => x !== id) : [...v, id]);
  const toggleAllFiltered = (checked) => setSelectedCaseIds(checked ? filteredCases.map((c) => c.id) : []);
  const canBulkClaim = data.currentUser.role === "user" || activity.audience === "self" && activity.createdBy === data.currentUser.id;
  const runBulkClaim = async () => {
    if (await onBulkClaim(selectedCaseIds)) setSelectedCaseIds([]);
  };
  const runBulkCorrection = async () => {
    if (await onBulkCorrect(selectedCaseIds, correctionColumn, correctionValue)) {
      setSelectedCaseIds([]);
      setShowCorrection(false);
      setCorrectionValue("");
    }
  };
  const exportCases = () => {
    const rows = all.map((c) => ({ ...c.data, Etapa: activity.stages[c.stage], Respons\u00E1vel: data.users.find((u) => u.id === c.ownerId)?.name || "N\xE3o atribu\xEDdo", "Prazo da entrega": c.deliveryDeadline ? (/* @__PURE__ */ new Date(`${c.deliveryDeadline}T12:00`)).toLocaleDateString("pt-BR") : "", Status: c.pendencyAt ? "Pendência" : c.completedAt ? "Conclu\xEDdo" : c.ownerId ? "Em andamento" : "Dispon\xEDvel", "Conclu\xEDdo em": c.completedAt ? new Date(c.completedAt).toLocaleString("pt-BR") : "" }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Casos");
    XLSX.writeFile(book, `${activity.name.replace(/[^a-z0-9áàâãéêíóôõúç _-]/gi, "").replace(/\s+/g, "_")}_casos.xlsx`);
  };
  return <div className="page"><button className="back" onClick={onBack}><ArrowLeft />Voltar</button><PageHead eyebrow="ATIVIDADE" title={activity.name} text={activity.description} action={<div className="head-actions">
<button className="secondary" onClick={() => setShowSpreadsheet(true)}><FileSpreadsheet />Planilha auxiliar</button>{!readOnly && <><button className="secondary" onClick={onFiles}><FolderOpen />Arquivos</button><button className="secondary" onClick={exportCases}><FileSpreadsheet />Exportar XLSX</button></>}{canManage && <><button className="secondary" onClick={onEdit}>Editar</button><button className="primary" onClick={onImport}><UploadCloud />Importar</button><button className="danger-button" onClick={onDelete}><Trash2 />Excluir</button></>}</div>} />
{canManage && activity.inboxFolder && <div className="activity-folder-banners"><div className="folder-import-banner"><FolderOpen /><span><b>Pasta de importação automática</b><code>{activity.inboxFolder}</code><small>Coloque um XLSX nesta pasta. Após o processamento, ele será movido para _processados ou _erros.</small></span></div><div className="folder-import-banner auxiliary-folder-banner"><FileSpreadsheet /><span><b>Pasta de planilhas auxiliares</b><code>{activity.auxiliaryFolder}</code><small>Insira aqui arquivos XLSX ou XLSM para os usuários visualizarem ou baixarem.</small></span></div></div>}
<div className="activity-summary"><div><span className="summary-icon violet"><ListChecks /></span><p><small>Total operacional</small><b>{operational.length}</b></p></div><div><span className="summary-icon orange"><Clock3 /></span><p><small>Em andamento</small><b>{running}</b></p></div><div><span className="summary-icon cyan"><CheckCircle2 /></span><p><small>Concluídos</small><b>{done}</b></p></div><div><span className="summary-icon pink"><CircleDot /></span><p><small>Disponíveis</small><b>{available}</b></p></div><div><span className="summary-icon pendency"><MessageSquare /></span><p><small>Pendências</small><b>{pendencies.length}</b></p></div><div className="goal-summary"><p><small>Meta da atividade</small><b>{activity.goal ? `${done} / ${activity.goal}` : "N\xE3o definida"}</b></p>{activity.goal > 0 && <span><i style={{ width: `${progress}%` }} /></span>}</div><div className={`deadline-summary ${activity.deadline && /* @__PURE__ */ new Date(`${activity.deadline}T23:59:59`) < /* @__PURE__ */ new Date() ? "overdue" : ""}`}><Clock3 /><p><small>Prazo de entrega</small><b>{activity.deadline ? (/* @__PURE__ */ new Date(`${activity.deadline}T12:00:00`)).toLocaleDateString("pt-BR") : "N\xE3o definido"}</b></p></div></div><div className="workflow">{activity.stages.map((st, i) => <React.Fragment key={i}><div><i style={{ background: i === 0 ? activity.color : "" }}>{i === activity.stages.length - 1 ? <Check /> : i + 1}</i><span><small>ETAPA {i + 1}</small><b>{st}</b></span></div>{i < activity.stages.length - 1 && <ArrowRight />}</React.Fragment>)}</div><section className="panel cases"><div className="tabs">{[["pending", "Pendentes"], ["free", "Dispon\xEDveis"], ["mine", "Meus casos"], ["done", "Conclu\xEDdos"], ["pendencies", "Pendências"], ["issues", "Com observa\xE7\xE3o"]].filter(([id]) => !readOnly || id !== "mine").map(([id, label]) => <button className={tab === id ? "active" : ""} onClick={() => setTab(id)} key={id}>{label}</button>)}</div><div className="table-tools"><div className="case-filter-group multi-case-filters"><div className="search global-case-search"><Search /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar em todas as colunas..." /></div><div className="column-filter-list"><div className="column-filter-heading"><b>Filtros por coluna</b><small>Todos os filtros abaixo serão aplicados em conjunto.</small></div>{columnFilters.map((filter) => <div className="column-filter-row" key={filter.id}><select className="column-filter" value={filter.column} onChange={(e) => updateColumnFilter(filter.id, "column", e.target.value)}><option value="">Selecione uma coluna</option>{activity.columns.map((column) => <option key={column} value={column}>{column}</option>)}</select><div className="search"><Search /><input value={filter.value} disabled={!filter.column} onChange={(e) => updateColumnFilter(filter.id, "value", e.target.value)} placeholder={filter.column ? `Filtrar por ${filter.column}...` : "Escolha uma coluna"} /></div><button type="button" className="icon-button remove-filter" onClick={() => removeColumnFilter(filter.id)} title="Remover filtro"><X /></button></div>)}</div><div className="column-filter-actions"><button type="button" className="secondary" onClick={addColumnFilter}><Plus />Adicionar filtro</button>{activeColumnFilters.length > 0 && <button type="button" className="text-link" onClick={clearColumnFilters}>Limpar filtros</button>}</div><select className="owner-filter" value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)}><option value="">Todos os responsáveis</option><option value="unassigned">Não atribuídos</option>{data.users.filter((u) => u.role === "user").map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div><span>{filteredCases.length} caso(s) · página {currentPage} de {totalPages}</span></div>{!readOnly && selectedCaseIds.length > 0 && <div className="bulk-actions"><label><input type="checkbox" checked={allFilteredSelected} onChange={(e) => toggleAllFiltered(e.target.checked)} /><span><b>{selectedCaseIds.length} selecionado(s)</b><small>{allFilteredSelected ? "Todos os resultados filtrados" : "Sele\xE7\xE3o parcial"}</small></span></label><div>{canBulkClaim && <button className="primary" onClick={runBulkClaim}>Assumir selecionados</button>}<button className="secondary" onClick={() => {
    setCorrectionColumn(activity.columns[0] || "");
    setShowCorrection(true);
  }}>Corrigir coluna</button><button className="text-link" onClick={() => setSelectedCaseIds([])}>Limpar seleção</button></div></div>}{activity.columns.length && cs.length ? <><div className="table-scroll"><table><thead><tr>{!readOnly && <th className="select-cell"><input type="checkbox" checked={allFilteredSelected} onChange={(e) => toggleAllFiltered(e.target.checked)} title="Selecionar todos os resultados filtrados" /></th>}{activity.columns.map((c) => <th key={c}>{c}</th>)}<th>ETAPA</th><th>RESPONSÁVEL</th><th>OBSERVAÇÃO</th><th>LEVANTAMENTO EM CAMPO</th><th>PRAZO DA ENTREGA</th><th>AÇÃO</th></tr></thead><tbody>{cs.map((c) => {
    const owner = data.users.find((u) => u.id === c.ownerId);
    return <tr key={c.id} className={selectedCaseIds.includes(c.id) ? "selected-case" : ""}>{!readOnly && <td className="select-cell"><input type="checkbox" checked={selectedCaseIds.includes(c.id)} onChange={() => toggleCase(c.id)} /></td>}{activity.columns.map((col, i) => <td key={col}>{i === 0 ? <b>{String(c.data[col] ?? "")}</b> : String(c.data[col] ?? "")}</td>)}<td><span className="stage-pill">{activity.stages[c.stage]}</span></td><td>{owner ? <span className="owner"><Avatar user={owner} small />{owner.name}</span> : <span className="muted">Não atribuído</span>}</td><td>{readOnly ? <span className={`note-button ${c.issueNote ? "has-note" : ""}`}><MessageSquare /><span>{c.issueNote || "\u2014"}</span></span> : <button className={`note-button ${c.issueNote ? "has-note" : ""}`} onClick={() => onNote(c)}><MessageSquare /><span>{c.issueNote ? c.issueNote.slice(0, 42) : "Adicionar texto"}</span></button>}</td><td>{readOnly ? <span className={`field-button ${c.fieldNoteNumber ? "active" : ""}`}><Timer /><span>{c.fieldNoteNumber ? <><b>{c.fieldNoteNumber}</b><small>{Math.max(0, Math.floor((Date.now() - new Date(c.fieldStartedAt)) / 864e5))} dia(s)</small></> : "\u2014"}</span></span> : <button className={`field-button ${c.fieldNoteNumber ? "active" : ""}`} onClick={() => onNote(c)}><Timer /><span>{c.fieldNoteNumber ? <><b>{c.fieldNoteNumber}</b><small>{Math.max(0, Math.floor((Date.now() - new Date(c.fieldStartedAt)) / 864e5))} dia(s)</small></> : "Informar nota"}</span></button>}</td><td>{data.currentUser.role === "admin" ? <input className={`case-deadline ${c.deliveryDeadline && /* @__PURE__ */ new Date(`${c.deliveryDeadline}T23:59:59`) < /* @__PURE__ */ new Date() && !c.completedAt ? "overdue" : ""}`} type="date" value={c.deliveryDeadline || ""} onChange={(e) => onDeadline(c.id, e.target.value)} /> : <span className={`deadline-readonly ${c.deliveryDeadline && /* @__PURE__ */ new Date(`${c.deliveryDeadline}T23:59:59`) < /* @__PURE__ */ new Date() && !c.completedAt ? "overdue" : ""}`}>{c.deliveryDeadline ? (/* @__PURE__ */ new Date(`${c.deliveryDeadline}T12:00`)).toLocaleDateString("pt-BR") : "\u2014"}</span>}</td><td>{readOnly ? <span className="muted">Somente leitura</span> : c.pendencyAt ? <button className="resolve-pendency" onClick={() => onAction(c.id, "resolve-pendency")}>Retirar pendência</button> : !c.ownerId ? <button className="claim" onClick={() => onAction(c.id, "claim")}>Assumir</button> : c.completedAt ? <span className="complete"><CheckCircle2 />Concluído</span> : c.ownerId === data.currentUser.id || data.currentUser.role === "admin" ? <span className="case-actions">{c.stage < activity.stages.length - 2 && <button className="secondary" onClick={() => onAction(c.id, "advance")}>Avançar</button>}<button className="pendency-button" onClick={() => onAction(c.id, "pendency")}><MessageSquare />Pendência</button><button className="primary" onClick={() => onAction(c.id, "complete")}><Check />Concluir</button></span> : <span className="muted">Em tratamento</span>}</td></tr>;
  })}</tbody></table></div>{totalPages > 1 && <div className="pagination"><button className="secondary" disabled={currentPage === 1} onClick={() => setCasePage((p) => Math.max(1, p - 1))}><ArrowLeft />Anterior</button><div>{Array.from({ length: totalPages }, (_, i) => i + 1).filter((n) => n === 1 || n === totalPages || Math.abs(n - currentPage) <= 2).map((n, i, shown) => <React.Fragment key={n}>{i > 0 && n - shown[i - 1] > 1 && <span>…</span>}<button className={n === currentPage ? "active" : ""} onClick={() => setCasePage(n)}>{n}</button></React.Fragment>)}</div><button className="secondary" disabled={currentPage === totalPages} onClick={() => setCasePage((p) => Math.min(totalPages, p + 1))}>Próxima<ArrowRight /></button></div>}</> : <Empty title="Nenhum caso nesta visualização" text="Importe uma planilha ou altere o filtro selecionado." />}</section>
{showCorrection && <Modal title="Aplicar correção em lote" subtitle={`${selectedCaseIds.length} caso(s) selecionado(s)`} onClose={() => setShowCorrection(false)}><div className="modal-body"><div className="correction-warning">A alteração será registrada no histórico de cada caso.</div><label>Coluna da planilha<select value={correctionColumn} onChange={(e) => setCorrectionColumn(e.target.value)}>{activity.columns.map((column) => <option key={column} value={column}>{column}</option>)}</select></label><label>Novo valor<input value={correctionValue} onChange={(e) => setCorrectionValue(e.target.value)} placeholder="Digite o valor corrigido" /><small>Deixe vazio se desejar limpar o conteúdo desta coluna.</small></label></div><footer className="modal-foot"><button className="secondary" onClick={() => setShowCorrection(false)}>Cancelar</button><button className="primary" disabled={!correctionColumn} onClick={runBulkCorrection}>Aplicar correção</button></footer></Modal>}{showSpreadsheet && <AuxiliarySpreadsheetModal activity={activity} operatorCode={localStorage.getItem("kronos-operator-code") || ""} onClose={() => setShowSpreadsheet(false)} />}</div>;
}
function UserModal({ user, onClose, onSave }) {
  const [name, setName] = useState(user?.name || "");
  const [username, setUsername] = useState(user?.username || "");
  const [email, setEmail] = useState(user?.email || "");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(user?.role || "user");
  const [adminTitle, setAdminTitle] = useState(user?.adminTitle || "analista");
  return <Modal title={user ? "Editar usu\xE1rio" : "Novo usu\xE1rio"} subtitle="Configure as credenciais, perfil e posição hierárquica." onClose={onClose}><div className="modal-body"><label>Nome completo<input value={name} onChange={(e) => setName(e.target.value)} /></label><label>Usuário<input value={username} onChange={(e) => setUsername(e.target.value)} /></label><label>E-mail<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label><label>{user ? "Nova senha (opcional)" : "Senha"}<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label><label>Perfil<select value={role} onChange={(e) => setRole(e.target.value)}><option value="user">Técnico</option><option value="admin">Administrador</option></select></label>{role === "admin" && <label>Cargo do administrador<select value={adminTitle} onChange={(e) => setAdminTitle(e.target.value)}><option value="analista">Analista</option><option value="coordenador">Coordenador</option></select><small>Atividades de analistas são compartilhadas com coordenadores.</small></label>}</div><footer className="modal-foot"><button className="secondary" onClick={onClose}>Cancelar</button><button className="primary" disabled={!name || !username || !user && !password} onClick={() => onSave({ name, username, email, password, role, adminTitle: role === "admin" ? adminTitle : null })}>Salvar usuário</button></footer></Modal>;
}
function UsersPage({ data, onAdd, onEdit, onStatus, onDelete }) {
  return <div className="page"><PageHead eyebrow="ADMINISTRAÇÃO" title="Usuários" text="Gerencie credenciais, perfis, cargos e acessos." action={<button className="primary" onClick={onAdd}><Plus />Novo usuário</button>} /><section className="panel users-table">{data.users.length ? <table><thead><tr><th>USUÁRIO</th><th>LOGIN</th><th>CÓDIGO PÚBLICO</th><th>PERFIL</th><th>CARGO</th><th>STATUS</th><th>EM ANDAMENTO</th><th>AÇÕES</th></tr></thead><tbody>{data.users.map((u) => <tr key={u.id} className={!u.active ? "inactive-row" : ""}><td><span className="owner"><Avatar user={u} /><span><b>{u.name}</b><small>{u.email || "Sem e-mail"}</small></span></span></td><td>{u.username}</td><td><span className="public-code">{u.role === "user" ? u.publicCode : "\u2014"}</span></td><td><span className={`role ${u.role}`}>{u.role === "admin" ? "Administrador" : "T\xE9cnico"}</span></td><td>{u.adminTitle ? <span className="job-title">{u.adminTitle}</span> : "\u2014"}</td><td><span className={`presence ${u.online ? "online" : ""} ${!u.active ? "disabled" : ""}`}><i />{!u.active ? "Desativado" : u.online ? "Online" : "Offline"}</span></td><td><b>{data.cases.filter((c) => c.ownerId === u.id && !c.completedAt && !c.pendencyAt).length}</b></td><td><div className="user-actions"><button className="icon-button" title="Editar" onClick={() => onEdit(u)}><MoreHorizontal /></button>{u.id !== data.currentUser.id && <><button className={`icon-button ${u.active ? "deactivate" : "activate"}`} title={u.active ? "Desativar usu\xE1rio" : "Reativar usu\xE1rio"} onClick={() => onStatus(u, !u.active)}>{u.active ? <UserX /> : <UserCheck />}</button><button className="icon-button delete" title="Excluir usuário" onClick={() => onDelete(u)}><Trash2 /></button></>}</div></td></tr>)}</tbody></table> : null}</section><div className="audit-note"><ShieldCheck /><span><b>Preservação de histórico</b> Usuários que já criaram atividades ou trataram casos devem ser desativados em vez de excluídos.</span></div></div>;
}
function Workspace({ data, onOpen }) {
  const mine = data.cases.filter((c) => c.ownerId === data.currentUser.id && !c.completedAt && !c.pendencyAt);
  return <div className="page"><PageHead eyebrow="MINHA OPERAÇÃO" title={`Ol\xE1, ${data.currentUser.name.split(" ")[0]}`} text="Continue os casos que estão sob sua responsabilidade." /><div className="metrics compact"><Metric Icon={Activity} label="Em andamento" value={mine.length} detail="casos com você" tone="violet" /><Metric Icon={CheckCircle2} label="Concluídos" value={data.cases.filter((c) => c.ownerId === data.currentUser.id && c.completedAt && !c.pendencyAt).length} detail="total finalizado" tone="pink" /><Metric Icon={ListChecks} label="Disponíveis" value={data.cases.filter((c) => !c.ownerId && !c.pendencyAt).length} detail="casos para assumir" tone="cyan" /></div><section className="panel"><div className="panel-title"><div><h2>Meus casos</h2><p>Trabalho em andamento</p></div></div>{mine.length ? <div className="my-cases">{mine.map((c) => {
    const a = data.activities.find((x) => x.id === c.activityId);
    return <button onClick={() => onOpen(a.id)} key={c.id}><i style={{ background: a.color }}>{initials(a.name)}</i><span><b>{String(Object.values(c.data)[0])}</b><small>{a.name} · {a.stages[c.stage]}</small></span><ArrowRight /></button>;
  })}</div> : <Empty icon={CheckCircle2} title="Nenhum caso pendente" text="Acesse Atividades para assumir um novo caso." />}</section></div>;
}
function PasswordPage({ onSave }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const passwordChecks = [newPassword.length >= 8, /[A-Z]/.test(newPassword) && /[a-z]/.test(newPassword), /\d/.test(newPassword), /[^A-Za-z0-9]/.test(newPassword)];
  const passwordStrength = passwordChecks.filter(Boolean).length;
  const strengthLabel = ["Digite uma nova senha", "Fraca", "Razoável", "Boa", "Forte"][passwordStrength];
  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (newPassword !== confirmation) {
      setError("A confirma\xE7\xE3o n\xE3o coincide com a nova senha.");
      return;
    }
    setBusy(true);
    const ok = await onSave({ currentPassword, newPassword });
    if (ok) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
    }
    setBusy(false);
  };
  return <div className="page password-page"><PageHead eyebrow="SEGURANÇA DA CONTA" title="Alterar senha" text="Mantenha suas credenciais protegidas e atualizadas." /><div className="password-layout"><aside className="password-guide"><div className="security-illustration"><span><ShieldCheck /></span><i><KeyRound /></i></div><div><span className="security-label">ACESSO SEGURO</span><h2>Proteja sua conta</h2><p>Escolha uma senha exclusiva que seja difícil de adivinhar e fácil para você lembrar.</p></div><ul><li><Check />A alteração é aplicada imediatamente</li><li><Check />Sua sessão atual continuará ativa</li><li><Check />A senha nunca é armazenada em texto</li></ul></aside><section className="panel password-panel"><header className="password-form-head"><span><KeyRound /></span><div><h2>Defina uma nova senha</h2><p>Primeiro, confirme que esta conta pertence a você.</p></div></header><form onSubmit={submit}><label><span>Senha atual</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Digite sua senha atual" /></label><div className="password-divider"/><label><span>Nova senha</span><input type="password" minLength="8" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Crie uma senha segura" /></label><div className={`password-strength strength-${passwordStrength}`}><div>{passwordChecks.map((valid, index) => <i className={valid ? "valid" : ""} key={index}/>)}</div><span>{strengthLabel}</span></div><div className="password-rules"><span className={passwordChecks[0] ? "valid" : ""}><Check />8 ou mais caracteres</span><span className={passwordChecks[1] ? "valid" : ""}><Check />Maiúscula e minúscula</span><span className={passwordChecks[2] ? "valid" : ""}><Check />Pelo menos um número</span><span className={passwordChecks[3] ? "valid" : ""}><Check />Um caractere especial</span></div><label><span>Confirmar nova senha</span><input className={confirmation && confirmation !== newPassword ? "invalid" : confirmation ? "valid" : ""} type="password" minLength="8" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} placeholder="Repita a nova senha" />{confirmation && <small className={confirmation === newPassword ? "match" : "mismatch"}>{confirmation === newPassword ? "As senhas coincidem" : "As senhas não coincidem"}</small>}</label>{error && <div className="form-error">{error}</div>}<footer><button className="primary" disabled={busy || !currentPassword || newPassword.length < 8 || newPassword !== confirmation}>{busy ? "Alterando senha..." : <><KeyRound />Salvar nova senha</>}</button></footer></form></section></div></div>;
}
function App() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState("dashboard");
  const [activityId, setActivityId] = useState(null);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState("");
  const [theme, setTheme] = useState(() => localStorage.getItem("kronos-theme") || "light");
  const [operatorCode, setOperatorCode] = useState(() => localStorage.getItem("kronos-operator-code") || "");
  const [operators, setOperators] = useState([]);
  const sessionVersion = useRef(0);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("kronos-theme", theme);
  }, [theme]);
  const load = async (showLoading = true) => {
    const version = sessionVersion.current;
    if (showLoading) setLoading(true);
    try {
      const d = await API(PUBLIC_MODE ? "/api/public/bootstrap" : "/api/bootstrap");
      if (version !== sessionVersion.current) return;
      if (showLoading && !data) setPage(PUBLIC_MODE ? "dashboard" : d.currentUser.role === "admin" ? "dashboard" : "workspace");
      setData(d);
    } catch (e) {
      if (version !== sessionVersion.current) return;
      if (PUBLIC_MODE) setData(null);
      else if (e.message.includes("Sess\xE3o")) setData(null);
    } finally {
      if (version === sessionVersion.current) setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    const timer = setInterval(() => load(false), 3e4);
    return () => clearInterval(timer);
  }, []);
  const notify = (m) => {
    if (!m) return;
    setToast(m);
    setTimeout(() => setToast(""), 2800);
  };
  const execute = async (fn, msg) => {
    try {
      const result = await fn();
      await load();
      setModal(null);
      notify(typeof msg === "function" ? msg(result) : msg);
      return true;
    } catch (e) {
      notify(e.message);
      return false;
    }
  };
  const openActivity = (id) => {
    setActivityId(id);
    setPage("detail");
  };
  const activity = data?.activities.find((a) => a.id === activityId);
  const uploadImages = async (id, files) => {
    if (!files?.length) return;
    const form = new FormData();
    files.forEach((file) => {
      form.append("files", file);
      form.append("paths", file.webkitRelativePath || file.name);
    });
    const response = await fetch(`/api/activities/${id}/files`, { method: "POST", body: form });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "N\xE3o foi poss\xEDvel enviar a pasta de arquivos.");
  };
  const saveActivity = async (body, existing) => {
    const { imageFiles, ...payload } = body;
    if (existing) {
      await API(`/api/activities/${existing.id}`, { method: "PUT", body: JSON.stringify(payload) });
      await uploadImages(existing.id, imageFiles);
    } else {
      const created = await API("/api/activities", { method: "POST", body: JSON.stringify(payload) });
      await uploadImages(created.id, imageFiles);
    }
  };
  const selectOperator = (code) => {
    localStorage.setItem("kronos-operator-code", code);
    setOperatorCode(code);
  };
  if (loading && !data) return <div className="splash"><Logo large /><b>KRONOS</b><span>Carregando...</span></div>;
  if (PUBLIC_MODE && !data) return <div className="splash"><Logo large /><b>KRONOS</b><span>Não foi possível carregar a consulta pública.</span></div>;
  if (!data) return <Login onLogin={() => {
    sessionVersion.current += 1;
    load();
  }} />;
  const logout = async () => {
    sessionVersion.current += 1;
    setData(null);
    setLoading(false);
    setModal(null);
    setActivityId(null);
    setPage("dashboard");
    if (PUBLIC_MODE) {
      localStorage.removeItem("kronos-operator-code");
      setOperatorCode("");
      return;
    }
    try {
      await API("/api/logout", { method: "POST" });
    } catch {
    }
  };
  const caseAction = (id, action) => execute(() => API(PUBLIC_MODE ? `/api/public/cases/${id}/${action}` : `/api/cases/${id}/${action}`, { method: "POST", body: PUBLIC_MODE ? JSON.stringify({ code: operatorCode }) : void 0 }), action === "complete" ? "Caso conclu\xEDdo." : action === "pendency" ? "Caso movido para Pendências." : action === "resolve-pendency" ? "Caso retirado das Pendências." : action === "claim" ? "Caso atribu\xEDdo ao seu c\xF3digo." : "Caso avan\xE7ado.");
  const saveAnnotation = (caseItem, body) => execute(() => API(PUBLIC_MODE ? `/api/public/cases/${caseItem.id}/annotation` : `/api/cases/${caseItem.id}/annotation`, { method: "PUT", body: JSON.stringify(PUBLIC_MODE ? { ...body, code: operatorCode } : body) }), "Registro atualizado.");
  if (page === "password" && !PUBLIC_MODE) return <div className="app"><Navbar page={page} setPage={setPage} data={data} theme={theme} setTheme={setTheme} onOpen={openActivity} publicMode={false} onLogout={logout} /><main className="content"><PasswordPage onSave={(body) => execute(() => API("/api/me/password", { method: "PUT", body: JSON.stringify(body) }), "Senha alterada com sucesso.")} /></main>{toast && <div className="toast"><CheckCircle2 />{toast}</div>}</div>;
  return <div className="app"><Navbar page={page} setPage={setPage} data={data} theme={theme} setTheme={setTheme} onOpen={openActivity} publicMode={PUBLIC_MODE} onLogout={logout} /><main className="content">{page === "dashboard" && <Dashboard data={data} onNew={() => setModal({ type: "activity" })} onOpen={openActivity} />} {page === "indicators" && (PUBLIC_MODE || data.currentUser.role === "admin") && <Indicators data={data} onOpen={openActivity} />} {page === "activities" && <Activities data={data} onNew={() => setModal({ type: "activity" })} onOpen={openActivity} />} {page === "detail" && activity && <ActivityDetail data={data} activity={activity} onBack={() => setPage("activities")} onImport={() => setModal({ type: "import" })} onEdit={() => setModal({ type: "editActivity", activity })} onFiles={() => setModal({ type: "files" })} onNote={(caseItem) => setModal({ type: "caseNote", caseItem })} onDelete={() => {
    if (window.confirm(`Excluir a atividade ${activity.name} e todos os seus ${data.cases.filter((c) => c.activityId === activity.id).length} casos? Esta a\xE7\xE3o n\xE3o pode ser desfeita.`)) execute(async () => {
      await API(`/api/activities/${activity.id}`, { method: "DELETE" });
      setPage("activities");
      setActivityId(null);
    }, "Atividade exclu\xEDda.");
  }} onDeadline={(id, deadline) => execute(() => API(`/api/cases/${id}/deadline`, { method: "PUT", body: JSON.stringify({ deadline }) }), "Prazo da entrega atualizado.")} onAction={caseAction} onBulkClaim={(ids) => execute(() => API("/api/cases/bulk-claim", { method: "POST", body: JSON.stringify({ ids }) }), (result) => `${result.claimed} caso(s) assumido(s); ${result.skipped} ignorado(s).`)} onBulkCorrect={(ids, column, value) => execute(() => API("/api/cases/bulk-correction", { method: "PUT", body: JSON.stringify({ ids, column, value }) }), (result) => `${result.corrected} caso(s) corrigido(s); ${result.skipped} ignorado(s).`)} />} {page === "users" && !PUBLIC_MODE && <UsersPage data={data} onAdd={() => setModal({ type: "user" })} onEdit={(user) => setModal({ type: "user", user })} onStatus={(user, active) => execute(() => API(`/api/users/${user.id}/status`, { method: "PATCH", body: JSON.stringify({ active }) }), active ? "Usu\xE1rio reativado." : "Usu\xE1rio desativado.")} onDelete={(user) => {
    if (window.confirm(`Excluir definitivamente ${user.name}?`)) execute(() => API(`/api/users/${user.id}`, { method: "DELETE" }), "Usu\xE1rio exclu\xEDdo.");
  }} />} {page === "workspace" && !PUBLIC_MODE && <Workspace data={data} onOpen={openActivity} />}</main>{modal?.type === "activity" && <NewActivity onClose={() => setModal(null)} onSave={(body) => execute(() => saveActivity(body), "Atividade criada.")} />} {modal?.type === "editActivity" && <NewActivity activity={modal.activity} onClose={() => setModal(null)} onSave={(body) => execute(() => saveActivity(body, modal.activity), "Atividade atualizada.")} />} {modal?.type === "import" && <ImportModal activity={activity} onClose={() => setModal(null)} onImport={(columns, rows, defaultDeadline) => execute(() => API(`/api/activities/${activity.id}/import`, { method: "POST", body: JSON.stringify({ columns, rows, defaultDeadline }) }), `${rows.length} casos importados.`)} />} {modal?.type === "user" && <UserModal user={modal.user} onClose={() => setModal(null)} onSave={(body) => execute(() => API(modal.user ? `/api/users/${modal.user.id}` : "/api/users", { method: modal.user ? "PUT" : "POST", body: JSON.stringify(body) }), "Usu\xE1rio salvo.")} />} {modal?.type === "caseNote" && <CaseNoteModal caseItem={modal.caseItem} onClose={() => setModal(null)} onSave={(body) => saveAnnotation(modal.caseItem, body)} />} {modal?.type === "files" && <FilesModal activity={activity} operatorCode={operatorCode} onClose={() => setModal(null)} />} {toast && <div className="toast"><CheckCircle2 />{toast}</div>}</div>;
}
createRoot(document.getElementById("root")).render(<App />);
