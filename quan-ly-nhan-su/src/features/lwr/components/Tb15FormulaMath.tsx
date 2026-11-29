import type { FormulaNode } from "../lib/tb15-step10";

function Sourced({ text, source }: { text: string; source: string }) {
  return (
    <span tabIndex={0} className="group/src relative z-0 inline-block cursor-help border-b border-dotted border-[#0047AB] font-semibold text-[#0047AB] hover:z-30 focus:z-30 focus:outline-none">
      {text}
      <span role="tooltip" className="invisible absolute left-0 top-full z-30 mt-1 w-max max-w-xs rounded-md bg-slate-900 px-2 py-1.5 text-left text-xs font-normal leading-5 whitespace-normal text-white opacity-0 shadow-lg group-hover/src:visible group-hover/src:opacity-100 group-focus/src:visible group-focus/src:opacity-100">
        {source}
      </span>
    </span>
  );
}

/** Phân số B.0.3: tử nằm trên gạch ngang, mẫu nằm dưới. */
export function FormulaMath({ node }: { node: FormulaNode }) {
  if (node.kind === "text") {
    return node.source ? <Sourced text={node.text} source={node.source} /> : <span>{node.text}</span>;
  }
  if (node.kind === "row") {
    return (
      <span className="inline-flex max-w-full flex-wrap items-center justify-center gap-x-1 align-middle">
        {node.items.map((item, index) => <FormulaMath key={index} node={item} />)}
      </span>
    );
  }
  return (
    <span className="mx-0.5 inline-flex min-w-0 max-w-full flex-col items-stretch justify-center align-middle leading-tight">
      <span className="flex max-w-full flex-wrap items-center justify-center gap-x-0.5 border-b border-current px-1.5 pb-0.5 text-center">
        {node.num.map((item, index) => <FormulaMath key={index} node={item} />)}
      </span>
      <span className="flex max-w-full flex-wrap items-center justify-center gap-x-0.5 px-1.5 pt-0.5 text-center">
        {node.den.map((item, index) => <FormulaMath key={index} node={item} />)}
      </span>
    </span>
  );
}
