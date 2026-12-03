import sections from "@/content/best-reads.json";
import BestReadsRoll from "./BestReadsRoll";
import BestReadsSections from "./BestReadsSections";
import styles from "./BestReads.module.css";

const years = sections.flatMap(section => section.picks.map(pick => pick.year));

// Under the board, the picks from Carter's yearly "Best Things I Read"
// round-ups (content/best-reads.json, from scripts/best-reads.mjs), laid out as
// a newspaper: one section at a time, every pick the same size and in
// alphabetical order, so none ranks above another, on a parchment that unrolls
// from the foot of the paper. Every section is in the HTML; the sections bar
// only picks which one shows.
export default function BestReads() {
  return (
    <section className={styles.paper} aria-labelledby="best-reads-title">
      <header className={styles.mast}>
        <h2 id="best-reads-title" className={styles.title}>A collection of my favorite books, essays, and articles</h2>
        <p className={styles.dateline}>{Math.min(...years)} – {Math.max(...years)}</p>
      </header>
      <BestReadsSections topics={sections.map(({ topic }) => topic)}>
        {sections.map(({ topic, picks }) => {
          // A book's line is Carter's own note about it; an essay's is a quote from it.
          const Note = topic === "Books" ? "p" : "q";
          return (
            <article key={topic} aria-label={topic}>
              <BestReadsRoll topic={topic}>
                <ul className={styles.columns}>
                  {picks.map(pick => (
                    <li key={pick.href}>
                      <a className={styles.story} href={pick.href} target="_blank" rel="noopener noreferrer">
                        <h3 className={styles.headline}>{pick.title}</h3>
                        <span className={styles.byline}>by {pick.author}</span>
                        <Note className={styles.note}>{pick.quote}</Note>
                      </a>
                    </li>
                  ))}
                </ul>
              </BestReadsRoll>
            </article>
          );
        })}
      </BestReadsSections>
    </section>
  );
}
