import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { NORMAL, PARTS, PROOF, REPO } from "./data";
import Cases from "./parts/Cases";
import Hero, { type Bench } from "./parts/Hero";
import Limits from "./parts/Limits";
import Results from "./parts/Results";
import Sampling from "./parts/Sampling";
import Story from "./parts/Story";
import { Cube, Stretch, Wave } from "./parts/type";
import { calm, stage } from "./stage";

const Drum = lazy(() => import("./parts/Drum")); // three.js loads after the text

export default function App() {
  const [bench, setBench] = useState<Bench>({ fault: -1, state: "healthy", trying: -1 });
  const [live, setLive] = useState(true);
  const run = useRef(0);
  const intro = useRef<HTMLDivElement>(null);

  // the drum only renders while the hero or the story is on screen
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setLive(e.isIntersecting));
    io.observe(intro.current!);
    return () => io.disconnect();
  }, []);

  const breakPart = (i: number) => {
    run.current++;
    const off = i < 0 || (bench.fault === i && bench.state === "broken");
    stage.swapped = -1; stage.fault = off ? -1 : i; stage.front = off ? -1 : i;
    stage.bits = off ? NORMAL : PROOF[PARTS[i].id].broken;
    setBench(off ? { fault: -1, state: "healthy", trying: -1 } : { fault: i, state: "broken", trying: -1 });
  };

  const find = async () => {
    const me = ++run.current, fault = bench.fault;
    const pause = (ms: number) => new Promise((r) => setTimeout(r, calm ? 250 : ms));
    for (let i = 0; i <= fault; i++) {
      stage.front = i; stage.swapped = -1;
      setBench({ fault, state: "searching", trying: i });
      await pause(i ? 420 : 700); if (me !== run.current) return;
      stage.swapped = i;
      if (i === fault) stage.bits = PROOF[PARTS[i].id].fixed;
      await pause(620); if (me !== run.current) return;
    }
    setBench({ fault, state: "found", trying: fault });
  };

  return (
    <>
      <div className="ground" aria-hidden="true"><div className="iris" /></div>
      <Suspense fallback={null}><Drum onPick={breakPart} live={live} /></Suspense>
      <main id="top">
        <div ref={intro}>
          <Hero bench={bench} onBreak={breakPart} onFind={find} />
          <Story />
        </div>
        <Results />
        <Cases />
        <Sampling />
        <Limits />
      </main>
      <footer className="foot">
        <Stretch as="h2" lines={["Take it", "apart."]} />
        <div className="foot-side">
          <p>Everything runs on one laptop, with no online API: Qwen2.5-7B in 4-bit on an Intel GPU, Qdrant search, and a sampler written from scratch.</p>
          <Cube href={REPO} face="Read the code" back="Open GitHub" />
          <p className="by">Built by Rupesh Agarwal. <Wave href="https://rupesh-agarwal.vercel.app">See more of my work</Wave></p>
        </div>
      </footer>
    </>
  );
}
