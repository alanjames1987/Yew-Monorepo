import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import useBaseUrl from "@docusaurus/useBaseUrl";
import styles from "./styles.module.css";

type DocVideoProps = {
  // Path under docs/static, such as /video/search.mp4
  src: string;
  // What the video shows. Used as its caption and accessible name.
  title: string;
};

// A short, silent screen recording that loops like a GIF. It only starts
// on its own when the reader hasn't asked for reduced motion; the controls
// are always there to play, pause or scrub.
export default function DocVideo({ src, title }: DocVideoProps): ReactNode {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    video.play().catch(() => {
      // Autoplay refused (for example, data saver). The controls still work.
    });
  }, []);

  return (
    <figure className={styles.figure}>
      <video
        ref={ref}
        className={styles.video}
        src={useBaseUrl(src)}
        aria-label={title}
        controls
        muted
        loop
        playsInline
        preload="metadata"
      />
      <figcaption className={styles.caption}>{title}</figcaption>
    </figure>
  );
}
