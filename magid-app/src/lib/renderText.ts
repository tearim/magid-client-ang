import type { VNode } from './renderHtml';

export const TypingStyle = {
    byLetter: 'byLetter',
    byLetterIsolating: 'byLetterIsolating',
    byWord: 'byWord',
    byWordIsolating: 'byWordIsolating'
} as const;
export type TypingStyle = keyof typeof TypingStyle;

// The bookkeeping of `animation-resets-N` (when the reveal effect last started over, and the lines it was drawn for).
// rct keeps one of these for the whole module, shared by every text on the page; here each text owns its own
// (createTextResets), so two texts typing at once, or two Magids on a page, can't reset each other.
export interface TextResets {
    lastTimeCleared: number;
    lastRawLineUsed: string[];
}

export function createTextResets(): TextResets {
    return { lastTimeCleared: Date.now(), lastRawLineUsed: [] };
}

const br: VNode = { tag: 'br' };
const span = (className: string, ...children: VNode[]): VNode => ({ tag: 'span', attributes: { class: className }, children });

// rct's renderWithBreaks (lib/renderText.tsx), drawing the same nodes: line breaks, and the typing style's spans
// (the last letters or words at the reveal edge, or every letter or word on its own).
export function renderWithBreaks(
    text: string,
    typingStyle?: TypingStyle,
    animationResets: number = 0,
    resets: TextResets = createTextResets(),
): VNode[] {
    const lines = text.split(/\r?\n/);
    let needToClear = false;
    if ( animationResets > 0) {
        if (Date.now() > resets.lastTimeCleared + animationResets) {
            needToClear = true;
            resets.lastTimeCleared = Date.now();
        }
    }
    if ( typingStyle === TypingStyle.byLetterIsolating ) {
        return lines.flatMap((line, i) => {
            const words = line.split(/\s/);
            return [
                ...(i > 0 ? [br] : []),
                ...words.map((word) => {
                    const result: VNode[] = [];
                    for ( let j = 0; j < word.length; j++) {
                        result.push(span('animated', word[j]));
                    }
                    return span('word-joiner', ...result, ' ');
                }),
                br,
            ];
        });
    }
    if ( typingStyle === TypingStyle.byLetter ) {
        return lines.flatMap((line, i) => {
            if (animationResets > 0) {
                if (resets.lastRawLineUsed[i] === line && i === lines.length - 1) {
                    needToClear = false;
                }
                resets.lastRawLineUsed[i] = line;
                if (needToClear && i === lines.length - 1) {
                    resets.lastTimeCleared = Date.now();
                    needToClear = false;
                    return [...(i > 0 ? [br] : []), line];
                }
            }
            return [
                ...(i > 0 ? [br] : []),
                line.substring(0, line.length - 4),
                span('lastchar3', line.substring(line.length - 4, line.length - 3)),
                span('lastchar2', line.substring(line.length - 3, line.length - 2)),
                span('lastchar1', line.substring(line.length - 2, line.length - 1)),
                span('lastchar', line.substring(line.length - 1, line.length)),
            ];
        });
    }
    if (typingStyle === TypingStyle.byWord || typingStyle === TypingStyle.byWordIsolating ) {
        return lines.flatMap((line, i) => {
            if ( resets.lastRawLineUsed[i] === line && i === lines.length - 1) {
                needToClear = false;
            }
            resets.lastRawLineUsed[i] = line;
            const words = line.trim().split(/\s+/);
            if ( typingStyle === TypingStyle.byWordIsolating ) {
                return [...(i > 0 ? [br] : []), ...words.map((word) => span('animated', `${word} `))];
            }
            const lastWords = words.splice(-4);
            const remainder = words.join(" ");
            if ( needToClear && i === lines.length - 1) {
                resets.lastTimeCleared = Date.now();
                needToClear = false;
                return [...(i > 0 ? [br] : []), line, br];
            }
            return [
                ...(i > 0 ? [br] : []),
                remainder,
                ...(lastWords[0] !== undefined ? [span('lastchar3', ` ${lastWords[0]}`)] : []),
                ...(lastWords[1] !== undefined ? [span('lastchar2', ` ${lastWords[1]}`)] : []),
                ...(lastWords[2] !== undefined ? [span('lastchar1', ` ${lastWords[2]}`)] : []),
                ...(lastWords[3] !== undefined ? [span('lastchar', ` ${lastWords[3]}`)] : []),
            ];
        });
    }
    return lines.flatMap((line, i) => [...(i > 0 ? [br] : []), line]);
}
