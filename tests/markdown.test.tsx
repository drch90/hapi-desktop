import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { LinkContext, MarkdownRenderer, MarkdownTree } from '../src/renderer/components/Markdown'
import { renderMarkdownSections } from '../src/renderer/lib/markdown-preview'
import { nginxConfig } from './fixtures/nginx'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('@/lib/use-translation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'en' }),
}))
vi.mock('@/hooks/useCopyToClipboard', () => ({
  useCopyToClipboard: () => ({ copied: false, copy: vi.fn() }),
}))

afterEach(() => cleanup())

function codeLines(container: HTMLElement) {
  return [...container.querySelectorAll('[data-code-cell]')].map((cell) => cell.textContent)
}

describe('desktop Markdown', () => {
  it('preserves pasted user configuration verbatim without implicit Markdown code frames', () => {
    const { container, rerender } = render(<MarkdownRenderer content={nginxConfig} userMessage />)
    expect(container.querySelector('.user-text-literal')?.textContent).toBe(nginxConfig)
    expect(container.querySelector('pre, code, [data-hapi-code-block], .katex, h1')).toBeNull()
    rerender(<MarkdownRenderer content={nginxConfig} />)
    expect(container.querySelector('[data-hapi-code-block]')).not.toBeNull()
  })

  it('preserves every user character, including unindented comments, blank lines, tabs and Markdown syntax', () => {
    const raw =
      '# comment\r\n  two spaces\r\n\t\\(literal\\) **raw**<br> <img src=x>\r\n\t\t$host$uri\n\n\n' +
      '[Session](/sessions/example)\n\n```python\n  # fenced\n```\n\n- List\n> Quote\n~~~nginx\n  allow all;\n~~~\n  '
    const openSession = vi.fn()
    const { container } = render(
      <LinkContext.Provider value={{ openSession, openFile: vi.fn() }}>
        <MarkdownRenderer userMessage content={raw} />
      </LinkContext.Provider>,
    )
    expect(container.querySelector('.user-text-literal')?.textContent).toBe(raw)
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/sessions/example')
    expect(container.querySelector('a')?.textContent).toBe('[Session](/sessions/example)')
    fireEvent.click(container.querySelector('a')!)
    expect(openSession).toHaveBeenCalledWith('example')
    expect(
      container.querySelector(
        'br, pre, code, [data-hapi-code-block], img, .katex, strong, h1, ul, blockquote',
      ),
    ).toBeNull()
  })

  it('keeps assistant lists and quoted code formatted after displaying the same user source literally', () => {
    const content = '- Example\n\n      nested\n\n>     quoted'
    const { container, rerender } = render(<MarkdownRenderer userMessage content={content} />)
    expect(container.textContent).toBe(content)
    expect(container.querySelector('li, blockquote, [data-hapi-code-block]')).toBeNull()
    rerender(<MarkdownRenderer content={content} />)
    expect(container.querySelector('li [data-hapi-code-block]')).not.toBeNull()
    expect(container.querySelector('blockquote [data-hapi-code-block]')).not.toBeNull()
    expect(codeLines(container)).toEqual(['nested', 'quoted'])
  })

  it('keeps multiline inline code inline and single-line indented code in a code block', () => {
    const { container } = render(
      <MarkdownRenderer content={'Inline `first\nsecond` stays in a paragraph.\n\n    one indented line'} />,
    )
    expect(container.querySelector('p code')?.textContent).toBe('first second')
    expect(container.querySelector('p [data-hapi-code-block]')).toBeNull()
    expect(container.querySelectorAll('[data-hapi-code-block]')).toHaveLength(1)
    expect(codeLines(container)).toEqual(['one indented line'])
  })

  it('preserves code indentation and blank lines in fences nested in lists and quotes', () => {
    const { container } = render(
      <MarkdownRenderer
        preserveSingleLineBreaks
        content={[
          '- Example',
          '',
          '  ```C++ title="example.cpp"',
          '  int main() {',
          '  \treturn 0;',
          '',
          '  }',
          '  ```',
          '',
          '> ~~~',
          '> plain',
          '>   indented',
          '> ~~~',
        ].join('\n')}
      />,
    )
    expect(container.querySelector('li [data-hapi-code-block]')).not.toBeNull()
    expect(container.querySelector('blockquote [data-hapi-code-block]')).not.toBeNull()
    expect(codeLines(container)).toEqual(['int main() {', '\treturn 0;', '', '}', 'plain', '  indented'])
    expect(container.querySelector('[data-hapi-code-block]')?.textContent).toContain('c++')
  })

  it('renders Web math delimiters without interpreting currency or code as math', () => {
    const { container } = render(
      <MarkdownRenderer
        preserveSingleLineBreaks
        content={
          String.raw`Inline \(x^2 + y^2\).

\[
\frac{1}{2}
\]

$$
\sum_{n=1}^{3} n
$$

$200/mo and $80 stay literal; ~home~ and ~~removed~~.

Literal: ` +
          '`\\(code\\)`' +
          '\n\n```latex\n\\[not math\\]\n```'
        }
      />,
    )
    expect(container.querySelectorAll('.katex')).toHaveLength(3)
    expect(container.querySelectorAll('.katex-display')).toHaveLength(2)
    expect(container.querySelector('.katex-error')).toBeNull()
    expect(container.textContent).toContain('$200/mo and $80 stay literal; ~home~')
    expect(container.querySelectorAll('del')).toHaveLength(1)
    expect(container.querySelector('p code')?.textContent).toBe('\\(code\\)')
    expect(codeLines(container)).toEqual(['\\[not math\\]'])
  })

  it('retains user line breaks without changing ordinary Markdown paragraphs', () => {
    const content = 'first\nsecond\n\nthird'
    const { container, rerender } = render(<MarkdownRenderer content={content} />)
    expect(container.querySelectorAll('br')).toHaveLength(0)
    rerender(<MarkdownRenderer content={content} preserveSingleLineBreaks />)
    expect(container.querySelectorAll('br')).toHaveLength(1)
    expect(container.querySelectorAll('p')).toHaveLength(2)
  })

  describe.each(['message', 'background preview'])('formatting in %s', (view) => {
    function renderContent(content: string) {
      return render(
        view === 'message' ? (
          <MarkdownRenderer content={content} />
        ) : (
          renderMarkdownSections(content).map(({ tree }, i) => <MarkdownTree key={i} tree={tree} />)
        ),
      ).container
    }

    it('renders table breaks while preserving code and escaped examples', () => {
      const content = [
        '| 型号 | 功率 / 接口 |',
        '| --- | --- |',
        '| **10号 Ultra**<br>*(AD1204U)* | 120W<BR/>3C1A<br />带屏 |',
        '',
        '甲<br>乙。`<br>` 和 \\<br> 是示例。甲<br title="literal">乙。',
        '',
        '```text',
        '<br />',
        '```',
      ].join('\n')
      const container = renderContent(content)
      expect(container.querySelector('td strong + br + em')?.textContent).toBe('(AD1204U)')
      expect(container.querySelectorAll('td:nth-child(2) br')).toHaveLength(2)
      expect(container.querySelectorAll('p br')).toHaveLength(1)
      expect(container.querySelector('p code')?.textContent).toBe('<br>')
      expect(container.querySelector('p')?.textContent).toContain('和 <br> 是示例')
      expect(codeLines(container)).toEqual(['<br />'])
    })

    it('keeps Markdown following consecutive break and rule lines, including distant references', () => {
      const content =
        '甲\n<br>\n乙\n\n<BR>\n<br />\n<hr/>\n[资料][file] 和 **正文**\n\n[file]: docs/result.md'
      const container = renderContent(content)
      expect(container.querySelectorAll('br')).toHaveLength(3)
      expect(container.querySelectorAll('p br')).toHaveLength(1)
      expect(container.querySelector('hr + p a')?.getAttribute('href')).toBe('docs/result.md')
      expect(container.querySelector('hr + p strong')?.textContent).toBe('正文')
    })

    it('pairs inline formatting locally and preserves incomplete or unsupported markup as text', () => {
      const container = renderContent(
        [
          'H<SUB>2</sub>O，面积 m<sup>2</sup>，按 <kbd>Ctrl+<b>K</b></kbd>。<mark>*重点*</mark>。',
          '| 型号 | 说明 |\n| --- | --- |\n| <sup>未闭合 | 后续</sup> |',
          '<kbd title="example">示例</kbd>，`<sup>2</sup>`。',
          '<details><summary>说明</summary>保留正文</details>',
          '<!-- 备注 -->',
        ].join('\n\n'),
      )
      expect(container.querySelector('sub')?.textContent).toBe('2')
      expect(container.querySelector('sup')?.textContent).toBe('2')
      expect(container.querySelector('kbd > b')?.textContent).toBe('K')
      expect(container.querySelector('mark > em')?.textContent).toBe('重点')
      expect(container.querySelector('table sup, kbd[title], details')).toBeNull()
      expect(container.querySelector('td')?.textContent).toBe('<sup>未闭合')
      expect(container.querySelector('code')?.textContent).toBe('<sup>2</sup>')
      expect(container.textContent).toContain('<kbd title="example">示例</kbd>')
      expect(container.textContent).toContain('<details><summary>说明</summary>保留正文</details>')
      expect(container.textContent).not.toContain('备注')
    })

    it('renders bare inline code tags with literal Markdown and decodes HTML references once', () => {
      const container = renderContent(
        [
          '按 <CODE>**粗体**<br> `x` \\(y\\) &lt;b&gt; &amp;lt; &#35;</code> 查看 **正文** 和 \\(z\\)。',
          '| 写法 | 说明 |\n| --- |\n| <code>$x$ ~~y~~</code> | A<br>B |',
          '未配对 <code> 正文；另有 <code>已配对</code>。',
          '示例 `<code>原样</code>`、\\<code>转义</code> 和 <code title="示例">属性</code>。',
        ].join('\n\n'),
      )
      expect([...container.querySelectorAll('code')].map((node) => node.textContent)).toEqual([
        '**粗体**<br> `x` \\(y\\) <b> &lt; #',
        '$x$ ~~y~~',
        '已配对',
        '<code>原样</code>',
      ])
      expect(container.querySelector('p strong')?.textContent).toBe('正文')
      expect(container.querySelectorAll('.katex')).toHaveLength(1)
      expect(container.querySelector('td br')).not.toBeNull()
      expect(container.textContent).toContain('未配对 <code> 正文')
      expect(container.textContent).toContain('<code>转义</code> 和 <code title="示例">属性</code>')
    })

    it('preserves whitespace and Markdown examples in HTML pre blocks', () => {
      const lines = ['\tif (a &lt; b) {', '  **原样** <br> \\(x\\)', '', '| A | B |', '| --- |', '}']
      const container = renderContent(
        [
          '  <PRE><code>' + lines.join('\n') + '</code></pre>',
          '> <pre>  &amp;lt;\n> \t示例</pre>',
          '<pre>  <code>前后留白</code>\t</pre>',
          '| A | B |\n| --- |\n| 左 | 右 |',
          '```html\n<pre><code>**原样**</code></pre>\n```',
          '<pre class="example">带属性</pre>',
        ].join('\n\n'),
      )
      expect(codeLines(container)).toEqual([
        '\tif (a < b) {',
        ...lines.slice(1),
        '  &lt;',
        '\t示例',
        '  前后留白\t',
        '<pre><code>**原样**</code></pre>',
      ])
      expect(container.querySelector('blockquote [data-hapi-code-block]')).not.toBeNull()
      expect(container.querySelectorAll('th')).toHaveLength(2)
      expect(container.textContent).toContain('<pre class="example">带属性</pre>')
    })

    it('closes emphasis and strikethrough between Chinese punctuation and text', () => {
      const container = renderContent(
        '其**额定功率（W）**及说明。按*“继续”*即可。用~~旧版（A）~~测试。65W~100W，snake_case_name。',
      )
      expect(container.querySelector('strong')?.textContent).toBe('额定功率（W）')
      expect(container.querySelector('em')?.textContent).toBe('“继续”')
      expect(container.querySelector('del')?.textContent).toBe('旧版（A）')
      expect(container.textContent).toBe(
        '其额定功率（W）及说明。按“继续”即可。用旧版（A）测试。65W~100W，snake_case_name。',
      )
    })
  })

  it('renders math fences and keeps invalid TeX readable without losing surrounding content', () => {
    const { container } = render(
      <MarkdownRenderer content={'```math\nx^2\n```\n\n\\(\\frac{1\\)\n\nStill readable.'} />,
    )
    expect(container.querySelector('.katex-display')).not.toBeNull()
    expect(container.querySelector('.katex-error')?.textContent).toBe('\\frac{1')
    expect(container.textContent).toContain('Still readable.')
  })

  it('keeps raw HTML and remote images inert', () => {
    const { container } = render(
      <MarkdownRenderer
        content={
          '<img src="https://example.com/tracker" onerror="alert(1)">\n\n![alt](https://example.com/image.png)\n\n[bad](javascript:alert%281%29)'
        }
      />,
    )
    expect(container.querySelector('img, script, iframe')).toBeNull()
    expect(container.textContent).toContain('[alt]')
    expect(container.querySelector('a')?.getAttribute('href')).not.toContain('javascript:')
  })

  it('follows footnotes within the clicked message without navigating or opening a file', () => {
    const openFile = vi.fn()
    const openSession = vi.fn()
    const { container } = render(
      <LinkContext.Provider value={{ openFile, openSession }}>
        <MarkdownRenderer content={'First[^1].\n\n[^1]: First note.'} />
        <MarkdownRenderer content={'Second[^1].\n\n[^1]: Second note.'} />
      </LinkContext.Provider>,
    )
    const messages = container.querySelectorAll('.markdown')
    const target = messages[1].querySelector('li')!
    const scrollIntoView = vi.fn()
    target.scrollIntoView = scrollIntoView
    fireEvent.click(messages[1].querySelector('sup a')!)
    expect(scrollIntoView).toHaveBeenCalled()
    expect(document.activeElement).toBe(target)
    const reference = messages[1].querySelector<HTMLAnchorElement>('sup a')!
    reference.scrollIntoView = vi.fn()
    fireEvent.click(messages[1].querySelector('[data-footnote-backref]')!)
    expect(document.activeElement).toBe(reference)
    expect(reference.tabIndex).toBe(0)
    expect(openFile).not.toHaveBeenCalled()
    expect(openSession).not.toHaveBeenCalled()
  })
})
