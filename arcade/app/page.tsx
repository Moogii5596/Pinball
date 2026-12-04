import Link from "next/link";
import { BricksArt, DropArt, FlipperArt, HolesArt } from "@/components/Art";
import { ReminderClient } from "@/components/ReminderClient";

const SOON = [
  { title: "Пинболл", note: "Флиппер, бампер, гурван бөмбөг", Art: FlipperArt },
  { title: "Шаарагтай машин", note: "12 нүх, ассан нүхэнд үржвэр", Art: HolesArt },
  { title: "Тоосго хагалах", note: "Цохиур, тоосго, гэнэтийн бонус", Art: BricksArt },
];

export default function Lobby() {
  return (
    <main className="lobby">
      <header className="marquee">
        <div className="khee" aria-hidden />
        <h1 className="wordmark">
          Гя<span className="flicker">л</span>баа
        </h1>
        <p className="tagline">Гэрэл, дуу, бөмбөг. Мөнгө ч үгүй, бооцоо ч үгүй, зүгээр л тоглоом.</p>
        <div className="khee" aria-hidden />
      </header>

      <section aria-label="Тоглоомууд" className="games">
        <Link href="/play/neon-drop/" className="card card-live">
          <DropArt />
          <div className="card-body">
            <h2>Неон унагаах</h2>
            <p>Бөмбөгөө онилж унагаа. Алтан хадаас оноог хоёр дахин өсгөнө, голын нарийн ам нь ×20.</p>
            <span className="card-cta">Тоглох →</span>
          </div>
        </Link>
        {SOON.map(({ title, note, Art }) => (
          <div key={title} className="card card-soon" aria-disabled>
            <Art />
            <div className="card-body">
              <h2>{title}</h2>
              <p>{note}</p>
              <span className="stamp">Удахгүй</span>
            </div>
          </div>
        ))}
      </section>

      <footer className="lobby-foot">
        <ReminderClient />
        <p>Худалдан авалт, зар сурталчилгаа, бүртгэл байхгүй. Оноо зөвхөн энэ төхөөрөмж дээр хадгалагдана.</p>
      </footer>
    </main>
  );
}
