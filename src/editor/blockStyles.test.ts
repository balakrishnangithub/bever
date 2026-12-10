import { describe, expect, it } from 'vitest';

import { withBlockStyles } from './blockStyles';

/** The page after it, as elements. */
const shown = (html: string) => {
  const page = document.createElement('div');
  page.innerHTML = withBlockStyles(html);
  return page;
};
const looks = (page: HTMLElement) =>
  [...page.querySelectorAll<HTMLElement>('span[style]')].map(
    (span) => `${span.textContent}|${span.style.fontFamily}|${span.style.fontSize}|${span.style.color}`,
  );

describe('the looks a block gives the text in it', () => {
  it('are put on the letters: a piece of code pasted as one block keeps its font and size', () => {
    const page = shown(
      '<div style="background-color:#ffffff; color:#000000; font-family: Menlo, monospace; font-size:9.0pt">' +
        '<span style="color:#000080; font-weight:bold">class</span> Fox {<br>}' +
        '</div>',
    );
    const run = page.querySelector<HTMLElement>('div > span');
    expect(run?.style.fontFamily).toBe('Menlo, monospace');
    expect(run?.style.fontSize).toBe('9pt');
    // Black is the ordinary dark: the text keeps the note's own ink.
    expect(run?.style.color).toBe('');
    // All of the block's text is in it, the span that has a colour of its own too.
    expect(run?.textContent).toBe('class Fox {}');
    expect(run?.querySelector('span')?.style.color).toBe('rgb(0, 0, 128)');
    expect(page.textContent).toBe('class Fox {}');
  });

  it('go on into the blocks inside, and each block has its own over them', () => {
    const page = shown(
      '<div style="font-size: 20px; color: rgb(200, 0, 0)">' +
        '<div>first</div>' +
        '<div style="font-size: 12px">second</div>' +
        '<ul><li>third</li></ul>' +
        '<div style="color: #333333">fourth</div>' +
        '</div>',
    );
    expect(looks(page)).toEqual([
      'first||20px|rgb(200, 0, 0)',
      'second||12px|rgb(200, 0, 0)',
      'third||20px|rgb(200, 0, 0)',
      // A dark grey of its own ends the red: the text is the note's ink again.
      'fourth||20px|',
    ]);
  });

  it("are put on a table's text from the table, cell by cell", () => {
    const page = shown(
      '<table style="font-size: smaller"><tbody><tr><td>one</td><td><div>two</div></td></tr></tbody></table>',
    );
    expect(looks(page)).toEqual(['one||smaller|', 'two||smaller|']);
    expect(page.querySelectorAll('td')).toHaveLength(2);
  });

  it('carry bold, slanted and underlined from a block as they carry a font', () => {
    const page = shown(
      '<div style="font-weight: bold; font-style: italic; text-decoration: underline">all three' +
        '<div style="font-weight: normal">not bold</div></div>',
    );
    const spans = [...page.querySelectorAll<HTMLElement>('span[style]')];
    expect(
      spans.map(
        (span) =>
          `${span.textContent}|${span.style.fontWeight}|${span.style.fontStyle}|${span.style.textDecoration}`,
      ),
    ).toEqual(['all three|bold|italic|underline', 'not bold||italic|underline']);
  });

  it('carry how text is aligned to the lines in a block, and make a line of text that is in a cell', () => {
    const page = shown(
      '<table style="text-align: center"><tbody><tr><td>in a cell</td><td style="text-align: left"><div>says left</div></td></tr></tbody></table>' +
        '<center><div>centred the old way</div></center>' +
        '<div align="right"><div>right by align</div><div style="text-align: left">left itself</div></div>',
    );
    const aligned = [...page.querySelectorAll<HTMLElement>('div')]
      .filter((line) => line.style.textAlign)
      .map((line) => `${line.textContent}|${line.style.textAlign}`);
    expect(aligned).toEqual([
      'in a cell|center',
      'centred the old way|center',
      'right by align|right',
      'left itself|left',
    ]);
    // The cell still has its text, in the line made for it.
    expect(page.querySelector('td')?.firstElementChild?.tagName).toBe('DIV');
    expect(page.querySelectorAll('td')[1]?.textContent).toBe('says left');
  });

  it('read a font element as a span that says the same', () => {
    const page = shown(
      '<div><font color="#ff0000" face="Courier New" size="5">red, of one width, large</font> and ' +
        '<b><font size="-1">smaller</font></b> and <font color="#000000">black is the ink</font></div>',
    );
    expect(page.querySelector('font')).toBeNull();
    expect(looks(page)).toEqual([
      'red, of one width, large|"Courier New"|24px|rgb(255, 0, 0)',
      'smaller||13px|',
    ]);
    expect(page.textContent).toBe('red, of one width, large and smaller and black is the ink');
  });

  it('leave alone a page without them, to the letter', () => {
    for (const html of [
      '<div>Plain</div>',
      '<div style="text-align: center">Centred, and says so itself</div>',
      '<div><span style="color: red; font-size: 20px">On the letters already</span></div>',
      '<div style="background-color: yellow">A ground of its own is no look of the letters</div>',
      '<p>&nbsp;<en-media hash="abc" type="image/png"></en-media></p>',
    ]) {
      expect(withBlockStyles(html)).toBe(html);
    }
  });

  it('leave alone what is kept as it is: a clipping, a block of code, what is not shown', () => {
    const clipping =
      '<div style="--en-clipped-content:article; font-size: 12px"><div style="font-size: 30px">Kept</div></div>';
    const code =
      '<div style="--en-codeblock:true; font-family: Monaco; font-size: 12px"><div>let x;</div></div>';
    const hidden = '<div style="display:none; font-size: 1px">bookkeeping</div>';
    const page = shown(`${clipping}${code}${hidden}<div style="font-size: 30px">Shown</div>`);
    expect(looks(page)).toEqual(['Shown||30px|']);
  });

  it('leave the space between blocks and a line that is only a break as they are', () => {
    const page = shown('<div style="font-size: 30px">\n  <div><br></div>\n  <div>text</div>\n</div>');
    expect(looks(page)).toEqual(['text||30px|']);
  });
});
