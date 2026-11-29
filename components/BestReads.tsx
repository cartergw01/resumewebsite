import sections from "@/content/best-reads.json";
import BestReadsRoll, { RolledUp } from "./BestReadsRoll";
import BestReadsSections from "./BestReadsSections";
import styles from "./BestReads.module.css";

const years = sections.flatMap(section => section.picks.map(pick => pick.year));
// Stories shown under each year on the open sheet: one row of two columns, so
// every year's round-up shows in every section; the rest of each year is rolled
// up under it until the section's roll is pressed.
const SHOWN = 2;

type Pick = (typeof sections)[number]["picks"][number];
// A section's stories after the lead, by year, newest first.
const byYear = (picks: Pick[]) => [...new Set(picks.map(pick => pick.year))]
  .sort((a, b) => b - a)
  .map(year => ({ year, picks: picks.filter(pick => pick.year === year) }))
  .filter(group => group.picks.length > 0);

// Under the board, the picks from Carter's yearly "Best Things I Read"
// round-ups (content/best-reads.json, from scripts/best-reads.mjs), laid out as
// a newspaper: one section at a time, its first pick as the lead story with the
// quote pulled out, then two stories under a heading for each year, in columns,
// with the rest rolled up like a parchment at the foot of the paper. Every
// section is in the HTML; the sections bar only picks which one shows.
export default function BestReads() {
  return (
    <section className={styles.paper} aria-labelledby="best-reads-title">
      <header className={styles.mast}>
        <h2 id="best-reads-title" className={styles.title}>A collection of my favorite books, essays, and articles</h2>
        <p className={styles.dateline}>{Math.min(...years)} – {Math.max(...years)}</p>
      </header>
      <BestReadsSections topics={sections.map(({ topic }) => topic)}>
        {sections.map(({ topic, picks }) => {
          const [lead, ...rest] = picks;
          const groups = byYear(rest);
          // A book's line is Carter's own note about it; an essay's is a quote from it.
          const Note = topic === "Books" ? "p" : "q";
          return (
            <article key={topic} aria-label={topic}>
              <a className={styles.lead} href={lead.href} target="_blank" rel="noopener noreferrer">
                <div>
                  <span className={styles.kicker}>{topic} · {lead.year}</span>
                  <h3 className={styles.leadTitle}>{lead.title}</h3>
                  <span className={styles.byline}>by {lead.author}</span>
                </div>
                <Note className={styles.pull}>{lead.quote}</Note>
              </a>
              {groups.some(group => group.picks.length > SHOWN) ? (
                <BestReadsRoll topic={topic}><Years topic={topic} groups={groups} note={Note} /></BestReadsRoll>
              ) : <Years topic={topic} groups={groups} note={Note} />}
            </article>
          );
        })}
      </BestReadsSections>
    </section>
  );
}

// A heading for each year, then its first stories in columns, and the rest of
// that year rolled up under them.
function Years({ topic, groups, note }: { topic: string; groups: { year: number; picks: Pick[] }[]; note: "p" | "q" }) {
  return groups.map(group => {
    const id = `best-reads-${topic}-${group.year}`.replace(/\W+/g, "-");
    const rest = group.picks.slice(SHOWN);
    return (
      <section key={group.year} aria-labelledby={id}>
        <h3 id={id} className={styles.year}>{group.year}</h3>
        <Stories picks={group.picks.slice(0, SHOWN)} note={note} />
        {rest.length > 0 ? <RolledUp><Stories picks={rest} note={note} /></RolledUp> : null}
      </section>
    );
  });
}

function Stories({ picks, note: Note }: { picks: Pick[]; note: "p" | "q" }) {
  return (
    <ul className={styles.columns}>
      {picks.map(pick => (
        <li key={pick.href}>
          <a className={styles.story} href={pick.href} target="_blank" rel="noopener noreferrer">
            <h4 className={styles.headline}>{pick.title}</h4>
            <span className={styles.byline}>by {pick.author}</span>
            <Note className={styles.note}>{pick.quote}</Note>
          </a>
        </li>
      ))}
    </ul>
  );
}
