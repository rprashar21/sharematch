export default function Pitch({ small = false }: { small?: boolean }) {
  return (
    <div className={`pitch ${small ? "small" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 460 290" fill="none">
        <defs>
          <pattern
            id="grass"
            width="66"
            height="290"
            patternUnits="userSpaceOnUse"
          >
            <rect width="33" height="290" fill="white" opacity=".025" />
          </pattern>
        </defs>
        <rect width="460" height="290" fill="url(#grass)" />
        <g stroke="white" strokeOpacity=".35" strokeWidth="1.4">
          <rect x="27" y="24" width="406" height="242" rx="3" />
          <path d="M230 24v242" />
          <circle cx="230" cy="145" r="40" />
          <circle cx="230" cy="145" r="2" fill="white" />
          <path d="M27 80h64v130H27m0-94h24v58H27M433 80h-64v130h64m0-94h-24v58h24" />
          <path d="M91 116a38 38 0 0 1 0 58m278-58a38 38 0 0 0 0 58" />
        </g>
        <g fill="#f5dba1" stroke="#1d694e" strokeWidth="4">
          <circle cx="69" cy="145" r="9" />
          <circle cx="135" cy="83" r="9" />
          <circle cx="130" cy="212" r="9" />
          <circle cx="197" cy="125" r="9" />
          <circle cx="195" cy="222" r="9" />
        </g>
        <g fill="#e6efdf" stroke="#1d694e" strokeWidth="4">
          <circle cx="390" cy="143" r="9" />
          <circle cx="321" cy="68" r="9" />
          <circle cx="332" cy="210" r="9" />
          <circle cx="266" cy="110" r="9" />
          <circle cx="267" cy="204" r="9" />
        </g>
        <circle cx="222" cy="157" r="5" fill="white" />
      </svg>
    </div>
  );
}
