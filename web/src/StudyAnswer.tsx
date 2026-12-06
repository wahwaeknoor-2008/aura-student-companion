import Markdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";

export default function StudyAnswer({ text }: { text: string }) {
  // Models use both TeX and Markdown math delimiters.
  const display = text
    .replace(
      /\\\[([\s\S]*?)\\\]/g,
      (_, math) => "\n$$\n" + math.trim() + "\n$$\n",
    )
    .replace(/\\\((.*?)\\\)/g, (_, math) => "$" + math.trim() + "$");
  return (
    <div className="study-answer">
      <Markdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[rehypeKatex]}
        skipHtml
        components={{ img: () => null, a: ({ children }) => <>{children}</> }}
      >
        {display}
      </Markdown>
    </div>
  );
}
