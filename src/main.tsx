import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import tg from "@twa-dev/sdk";
import {
  Shield,
  Users,
  Trophy,
  HeartHandshake,
  Building2,
  Gem,
  House,
  Search,
  UserRound,
  ArrowUpRight,
  ChevronRight,
  ChevronLeft,
  ShieldBan,
  Flag,
  ChevronsDown,
} from "lucide-react";
import { regions, ranks } from "./options.json";
import "@fontsource/russo-one";
import "./style.css";

tg.ready();
tg.expand();
const roles = {
  player: "Игрок",
  clan: "Представитель клана",
  organizer: "Организатор",
};
type Role = keyof typeof roles;
type Card = {
  id: string;
  name: string;
  username?: string;
  region: string;
  rank: string;
  role: Role;
  bio: string;
};
type Me = {
  profile?: Card;
  username?: string;
  blocks: Pick<Card, "id" | "name">[];
};
const login = "Откройте приложение в Telegram для доступа к данным.";
async function api(path: string, body?: object) {
  if (!tg.initData) throw Error(login);
  const r = await fetch("/api/" + path, {
    method: body ? (path === "me" ? "PUT" : "POST") : "GET",
    headers: {
      Authorization: "tma " + tg.initData,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!r.ok)
    throw Error(
      r.status === 401
        ? "Перезапустите приложение в Telegram"
        : r.status === 400
          ? "Проверьте поля формы"
          : r.status === 429
            ? "Слишком много запросов. Подождите минуту."
            : "Ошибка сервера. Попробуйте снова.",
    );
  return r.json();
}
const sections = [
  "Поиск клана",
  "Поиск игроков",
  "Турниры",
  "Знакомства",
  "Организации",
  "Спонсоры",
  "Главная",
  "Профиль",
  "Анкета",
];
const icons = [Shield, Users, Trophy, HeartHandshake, Building2, Gem];
function options(values: string[]) {
  return values.map((x) => <option key={x}>{x}</option>);
}
function Directory({ page, go }: { page: number; go: (n: number) => void }) {
  const [filter, set] = useState({ region: "", rank: "", q: "", page: 0 });
  const [rows, show] = useState<Card[]>();
  const [error, msg] = useState("");
  const [report, choose] = useState("");
  const [refresh, reload] = useState(0);
  useEffect(() => {
    let active = true;
    show(undefined);
    const params = new URLSearchParams({
      role: page ? "player" : "clan",
      page: String(filter.page),
      q: filter.q,
    });
    if (filter.region) params.set("region", filter.region);
    if (filter.rank) params.set("rank", filter.rank);
    const timer = setTimeout(
      () =>
        api("search?" + params)
          .then((x) => active && show(x))
          .catch((e) => active && msg(e.message)),
      250,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [filter, page, refresh]);
  function change(fields: Partial<typeof filter>) {
    msg("");
    set({ ...filter, page: 0, ...fields });
  }
  return (
    <>
      <div className="row">
        {["Кланы", "Игроки"].map((x, i) => (
          <button
            key={x}
            className={page === i ? "gold" : ""}
            onClick={() => go(i)}
          >
            {x}
          </button>
        ))}
      </div>
      <input
        aria-label="Поиск"
        placeholder="Поиск по названию или нику"
        maxLength={32}
        value={filter.q}
        onChange={(e) => change({ q: e.target.value })}
      />
      <div className="row">
        <select
          aria-label="Регион"
          onChange={(e) => change({ region: e.target.value })}
        >
          <option value="">Все регионы</option>
          {options(regions)}
        </select>
        <select
          aria-label="Ранг"
          onChange={(e) => change({ rank: e.target.value })}
        >
          <option value="">Все ранги</option>
          {options(ranks)}
        </select>
      </div>
      <p role="status">
        {error ||
          (!rows ? "Загрузка…" : !rows.length ? "Анкет не найдено" : "")}
      </p>
      {rows?.slice(0, 20).map((c) => (
        <article key={c.id}>
          <h2>{c.name}</h2>
          <strong>
            {c.region} · {c.rank}
          </strong>
          <p>{c.bio}</p>
          {c.username && (
            <a
              href={"https://t.me/" + c.username}
              target="_blank"
              rel="noreferrer"
            >
              @{c.username}
            </a>
          )}
          <div className="row">
            <button onClick={() => choose(report === c.id ? "" : c.id)}>
              <Flag /> Жалоба
            </button>
            <button
              onClick={async () => {
                try {
                  await api("block/" + c.id, {});
                  msg("Пользователь заблокирован");
                  reload(refresh + 1);
                } catch (e) {
                  msg(String(e));
                }
              }}
            >
              <ShieldBan /> Блокировать
            </button>
          </div>
          {report === c.id && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api("report/" + c.id, {
                    reason: new FormData(e.currentTarget).get("reason"),
                  });
                  choose("");
                  msg("Жалоба принята");
                } catch (e) {
                  msg(String(e));
                }
              }}
            >
              <textarea
                required
                name="reason"
                placeholder="Причина жалобы"
                minLength={3}
                maxLength={400}
              />
              <button>Отправить</button>
            </form>
          )}
        </article>
      ))}
      <div className="row">
        {filter.page > 0 && (
          <button onClick={() => change({ page: filter.page - 1 })}>
            Назад
          </button>
        )}
        {rows && rows.length > 20 && (
          <button onClick={() => change({ page: filter.page + 1 })}>
            Далее
          </button>
        )}
      </div>
    </>
  );
}
function App() {
  const [page, open] = useState(6);
  const [me, update] = useState<Me>();
  const [error, msg] = useState("");
  const p = me?.profile;
  const [role, select] = useState<Role>("player");
  function go(i: number) {
    open(i);
    msg("");
    window.scrollTo(0, 0);
    if (i === 8) select(p?.role || "player");
  }
  useEffect(() => {
    if (tg.initData)
      api("me")
        .then(update)
        .catch((e) => msg(e.message));
  }, []);
  const edit = (
    <button
      className="gold"
      disabled={!!tg.initData && !me}
      onClick={() => go(8)}
    >
      {p ? "Редактировать" : "Создать анкету"} <ChevronRight />
    </button>
  );
  return (
    <main>
      <header>
        <button onClick={() => go(6)}>
          <ChevronsDown className="logo" />
          SQUAD <strong>HUB</strong>
        </button>
        <button className="avatar" aria-label="Профиль" onClick={() => go(7)}>
          {p?.name[0] || <UserRound />}
        </button>
      </header>
      {page === 6 ? (
        <>
          <section>
            <small>PUBG MOBILE</small>
            <h1>
              Найди свою
              <br />
              <strong>команду</strong>
            </h1>
            {edit}
          </section>
          <h2>Разделы</h2>
          <div className="grid">
            {icons.map((Icon, i) => (
              <button key={i} onClick={() => go(i)}>
                <Icon />
                <ArrowUpRight className="arrow" />
                {sections[i]}
                {i > 1 && <span>В разработке</span>}
              </button>
            ))}
          </div>
          <footer>LudusHis Studio · v0.1.0</footer>
        </>
      ) : (
        <>
          <h2>
            <button aria-label="Назад" onClick={() => go(page === 8 ? 7 : 6)}>
              <ChevronLeft />
            </button>{" "}
            {sections[page]}
          </h2>
          {page < 2 ? (
            <Directory key={page} page={page} go={go} />
          ) : page < 6 ? (
            <p>Раздел в разработке</p>
          ) : page === 7 ? (
            <>
              <article>
                <h2>{p?.name || me?.username || "Моя анкета"}</h2>
                {p ? (
                  <>
                    <strong>{roles[p.role]}</strong>
                    <p>
                      {p.region} · {p.rank}
                    </p>
                    <p>{p.bio}</p>
                  </>
                ) : (
                  <p>
                    {tg.initData
                      ? me
                        ? "Анкета ещё не создана"
                        : "Загрузка…"
                      : login}
                  </p>
                )}
                {edit}
              </article>
              {me?.blocks.length ? <h2>Заблокированные</h2> : null}
              {me?.blocks.map((b) => (
                <button
                  key={b.id}
                  onClick={async () => {
                    try {
                      await api("unblock/" + b.id, {});
                      update(await api("me"));
                    } catch (e) {
                      msg(String(e));
                    }
                  }}
                >
                  Разблокировать · {b.name}
                </button>
              ))}
            </>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api(
                    "me",
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                  update(await api("me"));
                  go(7);
                } catch (e) {
                  msg(String(e));
                }
              }}
            >
              <label>
                Роль
                <select
                  name="role"
                  value={role}
                  onChange={(e) => select(e.target.value as Role)}
                >
                  {Object.entries(roles).map(([v, x]) => (
                    <option key={v} value={v}>
                      {x}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {role === "clan" ? "Название клана" : "Никнейм"}
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={32}
                  defaultValue={p?.name}
                />
              </label>
              <label>
                Регион
                <select name="region" defaultValue={p?.region}>
                  {options(regions)}
                </select>
              </label>
              <label>
                {role === "clan" ? "Минимальный ранг" : "Ранг"}
                <select name="rank" defaultValue={p?.rank}>
                  {options(ranks)}
                </select>
              </label>
              <label>
                Описание
                <textarea name="bio" maxLength={400} defaultValue={p?.bio} />
              </label>
              <p>
                {!tg.initData
                  ? login
                  : role === "organizer"
                    ? "Анкета организатора пока видна только вам."
                    : "Анкета и ваш @username будут видны в поиске."}
              </p>
              <button disabled={!tg.initData} className="gold">
                Сохранить
              </button>
            </form>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <nav>
        {[House, Search, UserRound].map((Icon, i) => (
          <button
            key={i}
            className={
              (page === 6 ? 0 : page < 2 ? 1 : page >= 7 ? 2 : -1) === i
                ? "active"
                : ""
            }
            onClick={() => go([6, 1, 7][i])}
          >
            <Icon />
            {["Главная", "Поиск", "Профиль"][i]}
          </button>
        ))}
      </nav>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
