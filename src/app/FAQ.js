import { ExternalLink } from "lucide-react";
const ITEMS = [
  {
    q: "Gdzie kupić ubezpieczenie studenckie?",
    a: "Możliwość zakupu tylko do 15.12.2025",
    href: "https://samorzad.pk.edu.pl/ubezpieczenia/",
  },
  {
    q: "Gdzie znajdę sale i budynek w którym mam zajęcia?",
    href: "https://samorzad.pk.edu.pl/mapa",
  },
  {
    q: "Gdzie znajdę syllabus WIEiK?",
    href: "https://wieik.pk.edu.pl/ksztalcenie/programy-studiow/",
  },
];

// Frequent questions as a list of links (each answer is a page of the university or the student union).
export default function FAQ() {
  return (
    <div className="settings-list">
      {ITEMS.map(item => (
        <a key={item.q} className="settings-row" href={item.href} target="_blank" rel="noopener noreferrer">
          <span className="settings-row-text"><strong>{item.q}</strong>{item.a && <small>{item.a}</small>}</span>
          <ExternalLink size={16} aria-hidden="true" />
        </a>
      ))}
    </div>
  );
}
