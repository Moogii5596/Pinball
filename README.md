# Пинболл бүртгэл

Шаарагтай пинболл (пачинко маягийн) машин дээрх цохилт бүрийг утсаар бүртгэж, машины бодит магадлалыг хэмжиж, хэдэн шаариг тавихыг зөвлөж, шаариг болон мөнгөний (₮) тайлан гаргадаг вэб апп.

Хаяг: https://moogii5596.github.io/Pinball/

> Апп хожих баталгаа өгөхгүй. Давуу тал батлагдаагүй үед үргэлж хамгийн бага бооцоо зөвлөнө. Машинд ямар нэг байдлаар нөлөөлөхгүй, зөвхөн ажиглалт бүртгэнэ.

## Технологи

Next.js (App Router, static export) · TypeScript strict · Tailwind CSS · Recharts · zod · Supabase (`pinball` schema) · Vitest

## Суулгах, ажиллуулах

```bash
npm install
npm run dev          # staging датабаазтай (http://localhost:3000/Pinball/)
npm run dev:local    # датабаазгүй, браузерын localStorage дээр (турших зориулалттай)
```

Шалгалтууд:

```bash
npm run lint
npm run typecheck
npm test
```

## Орчны тохиргоо (env)

| Файл | Орчин | Хэзээ ашиглагдах |
| --- | --- | --- |
| `.env.development` | staging | `npm run dev` |
| `.env.staging` | staging | `npm run build:staging` |
| `.env.production` | prod | `npm run build`, GitHub Actions |
| `.env.local` | таны өөрийн | бүгдийг дарж бичнэ, git-д орохгүй |

Хувьсагчид:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: зөвхөн publishable түлхүүр. Энэ түлхүүр браузерт ил очдог тул репод байж болно; датаг RLS хамгаална.
- `NEXT_PUBLIC_DATA_BACKEND=local`: Supabase-гүйгээр ажиллуулна.

`service_role` түлхүүрийг энэ репо, клиент код, GitHub Actions-д хэзээ ч оруулахгүй.

## Датабааз

Дата нь S Project-ийн Supabase төслүүдийн `pinball` schema-д хадгалагдана (staging: `qjkynhedibhiekkrlkjq`, prod: `phxpprrtmjdhhsfggeob`).

- SQL файлууд `supabase/pinball/` хавтаст дугаарлагдсан, бүгд idempotent. Дарааллаар нь SQL editor-т шууд ажиллуулна.
- `supabase db push`, `db reset`, DROP, TRUNCATE-ийг энэ репогоос **хэзээ ч** ажиллуулахгүй. Migration түүхэнд бүртгэдэггүй.
- Зөвхөн `pinball` schema-д хүрнэ.
- Хүснэгт бүр RLS-тэй: хэрэглэгч зөвхөн өөрийн мөрийг харна. `anon` эрхгүй.
- Шинэ төсөлд холбох бол Dashboard → Project Settings → Data API → Exposed schemas хэсэгт `pinball`-г нэмнэ.

Нэвтрэлт: Supabase Auth-ын байгаа хэрэглэгч имэйл + нууц үгээр нэвтэрнэ. Аппаас шинээр бүртгүүлэх боломжгүй.

## Бүтэц

```
app/                дэлгэцүүд: / (Тоглох), /report (Тайлан), /data (Дата ба тохиргоо)
components/         UI хэсгүүд
lib/stats.ts        магадлал, Келли бооцоо, Wilson, хи-квадрат
lib/money.ts        шааригийн дэвтэр, үлдэгдэл, дундаж өртөг, ₮ үнэлгээ
lib/simulate.ts     Монте-Карло (UI-д хараахан холбоогүй)
lib/data/           repository интерфэйс, Supabase ба local хэрэгжилт, нөөц, store
supabase/pinball/   SQL
```

Шааригийн дэвтрийн дүрэм: тоглолттой гүйлгээ тухайн тоглолтын гарт байгаа шааригт, тоглолтгүй гүйлгээ хадгалуулсан үлдэгдэлд үйлчилнэ. Үлдэгдлийг хаана ч хадгалахгүй, гүйлгээ болон цохилтоос бодно.

## Deploy

`main` салбар руу push хийхэд GitHub Actions (`.github/workflows/deploy.yml`) lint, typecheck, тест ажиллуулж, prod тохиргоогоор build хийгээд GitHub Pages-д гаргана.

Анх удаа: репогийн Settings → Pages → Source-ийг **GitHub Actions** болгоно.

Гараар build хийх:

```bash
npm run build           # prod → out/
npm run build:staging   # staging → out/
```

## Дараа нэмэгдэх

Офлайн дараалал (Dexie) ба PWA, Монте-Карло төсөөллийн дэлгэц, сар бүрийн нэгтгэл, Playwright тест.
