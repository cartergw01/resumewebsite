"use client";

import { Children, useState, type MouseEvent, type ReactNode } from "react";
import styles from "./BestReads.module.css";

// The newspaper's sections bar, and which section is showing.
export default function BestReadsSections({ topics, children }: { topics: string[]; children: ReactNode }) {
  const [active, setActive] = useState(0);
  const pages = Children.toArray(children);
  const pick = (index: number) => (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail) event.currentTarget.blur();
    setActive(index);
  };

  return <>
    <div className={styles.sections} role="group" aria-label="Sections">
      {topics.map((topic, index) => (
        <button key={topic} type="button" aria-pressed={index === active} onClick={pick(index)}>{topic}</button>
      ))}
    </div>
    {pages.map((page, index) => (
      <div key={topics[index]} className={styles.section} hidden={index !== active}>{page}</div>
    ))}
  </>;
}
