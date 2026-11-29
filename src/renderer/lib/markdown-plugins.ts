import type { PluggableList } from 'unified'
import remarkGfm from 'remark-gfm'
import remarkBreaks from 'remark-breaks'
import remarkCjkFriendly from 'remark-cjk-friendly/parseOnly'
import remarkCjkStrikethrough from 'remark-cjk-friendly-gfm-strikethrough/parseOnly'
import rehypeKatex from 'rehype-katex'
import remarkLatexBracketMath from '@/lib/remark-latex-bracket-math'
import remarkRepairTables from '@/lib/remark-repair-tables'
import { remarkUserText } from './remark-user-text'
import { remarkDesktopMath } from './remark-math'
import { remarkFormattingTags } from './remark-formatting-tags'

export type MarkdownOptions = { preserveSingleLineBreaks?: boolean; userMessage?: boolean }

const remarkPlugins: PluggableList = [
  [remarkGfm, { singleTilde: false }],
  remarkRepairTables,
  remarkCjkFriendly,
  [remarkCjkStrikethrough, { singleTilde: false }],
  remarkLatexBracketMath,
  remarkDesktopMath,
  remarkFormattingTags,
]
const remarkPluginsWithBreaks: PluggableList = [...remarkPlugins, remarkBreaks]
const userRemarkPlugins: PluggableList = [[remarkGfm, { singleTilde: false }], remarkUserText]
export const rehypePlugins: PluggableList = [rehypeKatex]

export function getRemarkPlugins(options: MarkdownOptions): PluggableList {
  return options.userMessage
    ? userRemarkPlugins
    : options.preserveSingleLineBreaks
      ? remarkPluginsWithBreaks
      : remarkPlugins
}
