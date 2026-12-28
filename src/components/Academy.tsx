import { useRef } from "react";
import { useInView } from "../lib/hooks";
import ElasticNetwork from "./academy/ElasticNetwork";
import LearningPath from "./academy/LearningPath";
import Untangle from "./academy/Untangle";

export default function Academy() {
  const network = useRef<HTMLDivElement>(null);
  const networkInView = useInView(network);

  return (
    <section id="academy" data-tone="light" className="section">
      <div className="wrap">
        <div className="grid gap-x-8 gap-y-6 lg:grid-cols-12">
          <h2 className="title lg:col-span-5">Pep Allele Academy</h2>
          <p className="lede text-ink-2 lg:col-span-7">
            We break down challenging scientific concepts into clear, practical
            knowledge. Students gain hands-on exposure to molecular biology,
            bioinformatics, and protein science, so they can bridge the gap between
            classroom learning and real-world applications.
          </p>
        </div>

        <div className="mt-20 grid gap-x-8 gap-y-3 lg:mt-28 lg:grid-cols-12">
          <h3 className="heading lg:col-span-5">Personalized Learning</h3>
          <p className="max-w-[65ch] text-ink-2 lg:col-span-7">
            At Pep Allele Academy, every learner moves at their own pace. We help
            students build a strong foundation in biotechnology and bioinformatics,
            then guide them into advanced areas like protein design, molecular
            biology, and computational tools.
          </p>
          <div className="mt-5 aspect-[2/3] max-h-[36rem] w-full overflow-hidden rounded-[28px] bg-surface md:aspect-[1168/540] md:max-h-none lg:col-span-12">
            <LearningPath />
          </div>
          <p className="small text-pretty text-ink-3 lg:col-span-12">
            Drag or flick the ball along the path, and steer at the fork.
          </p>
        </div>

        {/* Shared rows keep both headings, paragraphs and figures level. */}
        <div className="mt-20 grid gap-x-8 gap-y-20 lg:mt-24 lg:grid-cols-12 lg:grid-rows-[auto_auto_auto_auto] lg:gap-y-3">
          <div className="grid lg:grid-rows-subgrid content-start gap-y-3 lg:col-span-7 lg:row-span-4">
            <h3 className="heading">Trusted Content</h3>
            <p className="max-w-[60ch] text-ink-2">
              Our courses and resources are created by researchers and educators
              with expertise from IIT Bombay and international practical experience.
              All content is research-driven, simplified for easy understanding, and
              designed to spark curiosity in young minds.
            </p>
            <div className="mt-5 aspect-[6/7] overflow-hidden rounded-[28px] bg-surface sm:aspect-[7/5] lg:aspect-auto lg:h-[25rem] xl:h-[30rem]">
              <Untangle />
            </div>
            <p className="small text-pretty text-ink-3">
              Drag across the protein until the fold opens into one clear helix.
            </p>
          </div>

          <div className="grid lg:grid-rows-subgrid content-start gap-y-3 lg:col-span-5 lg:row-span-4">
            <h3 className="heading">Empowering Educators & Learners</h3>
            <p className="max-w-[60ch] text-ink-2">
              We provide structured modules, hands-on experiments, and digital
              learning tools that allow teachers to better support their students.
              Learners gain confidence, critical thinking skills, and the ability to
              apply science for real-world problem-solving.
            </p>
            <div
              ref={network}
              className="mt-5 aspect-square sm:aspect-[7/5] overflow-hidden rounded-[28px] bg-surface lg:aspect-auto lg:h-[25rem] xl:h-[30rem]"
            >
              <ElasticNetwork active={networkInView} />
            </div>
            <p className="small text-pretty text-ink-3">
              Pull or throw the educator, and every learner feels it.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
