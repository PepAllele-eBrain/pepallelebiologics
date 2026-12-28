import Logo from "./Logo";

const LINKS = [
  ["About us", "#about"],
  ["Academy", "#academy"],
  ["Courses", "#courses"],
  ["Services", "#services"],
  ["Contact us", "#contact"],
] as const;

const YEAR = new Date().getFullYear();

export default function Footer() {
  return (
    <footer data-tone="light">
      <div className="wrap">
        <div className="flex flex-col gap-8 border-t border-line pt-10 pb-10 md:flex-row md:items-end md:justify-between">
          <div>
            <Logo className="h-[72px] w-auto" />
          </div>
          <nav aria-label="Footer">
            <ul className="-mx-3 flex flex-wrap md:-mb-3">
              {LINKS.map(([label, href]) => (
                <li key={href}>
                  <a
                    href={href}
                    className="press flex min-h-11 items-center rounded-lg px-3 text-ink-2 decoration-1 underline-offset-4 hover:text-ink hover:underline"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="small flex flex-col gap-x-8 pb-8 text-ink-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex min-h-11 items-center">© {YEAR} Pep Allele Biologics</p>
          <a
            href="https://mymatrix.design"
            target="_blank"
            rel="noopener"
            className="press group flex min-h-11 items-center self-start rounded-lg sm:self-auto"
          >
            <span>
              Designed and Developed by{" "}
              <span className="font-medium text-ink underline decoration-mute underline-offset-4 group-hover:decoration-ink">
                mymatrix.design
              </span>
              <span className="sr-only"> (opens in a new tab)</span>
            </span>
          </a>
        </div>
      </div>
    </footer>
  );
}
