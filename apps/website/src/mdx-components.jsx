/**
 * Required by @next/mdx in the App Router — every MDX file renders through the
 * components returned here.
 *
 * Article bodies are rendered inside the `.content` wrapper (see the article
 * page), which carries all of their styling in `globals.css`, so nothing is
 * remapped here. Add an override only for markup CSS alone cannot express.
 */
export function useMDXComponents(components) {
  return { ...components }
}
