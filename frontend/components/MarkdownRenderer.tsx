'use client';

import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

export function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="prose prose-stone max-w-none prose-headings:text-[#1f1a17] prose-p:text-[#2e2723] prose-strong:text-[#1f1a17] prose-pre:bg-[#1f1a17] prose-pre:text-[#F7EBE3] prose-code:rounded prose-code:bg-[#EEE4CE] prose-code:px-1.5 prose-code:py-0.5 prose-code:text-[#953F4A] prose-code:before:content-none prose-code:after:content-none">
      <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
