// E_LAYOUT_IMAGE_SIZE_UNDECLARED: an embedded image (img, an img in a picture, video) declares its size before its file
// loads: both a width and a height, or one of them and an aspect-ratio. A declaration policy judged on the computed
// style (no layout, no file size): the layout-shift checks (E_LAYOUT_IMAGE_UNRESERVED, E_LAYOUT_IMAGE_RATIO) compute
// what the load moves where the file's size is known.
//
// Declared on an axis: a CSS width/height (inline-size/block-size) that is a definite length (px, %, vw, rem, em,
// calc(), …: not auto, the content keywords or a wide keyword), a dynamic value (bound at run time: some value is
// declared), else the width/height attribute in effect (a presentational hint: any author width/height overrides it).
// A ratio: a CSS aspect-ratio other than auto (w / h or auto w / h), else the ratio both attributes give
// (aspect-ratio: auto w / h, HTML §15.4.3), which an author aspect-ratio (auto included) overrides.
// Not declarations: min-/max- sizes, srcset/sizes, contain-intrinsic-size, object-fit, insets (an img between top: 0
// and bottom: 0 is stretched by Chromium and keeps its natural height in Firefox and WebKit, measured).

const notDefinite = /^(?:auto|none|initial|inherit|unset|revert|revert-layer|ua|fit-content|min-content|max-content|stretch|-webkit-fill-available|-moz-available|-webkit-fit-content|-moz-fit-content|-webkit-min-content|-webkit-max-content|intrinsic|min-intrinsic)(?![-\w])/i;

/** A size value known before the file loads (not auto, a content keyword or a wide keyword). */
export const definiteSize = value => value !== undefined && value !== null && String(value).trim() !== '' && !notDefinite.test(String(value).trim());

/**
 * style: the box's computed style before its attributes are applied ($sources: the winning author declarations,
 *   $dynamic: those whose value is known only at run time).
 * attributes: the dimension attributes in effect ({ width, height }: a number, 'dynamic' or undefined): the selected
 *   picture source's when it has either, else the img's (or video's) own.
 * percentHeightAuto: a percentage height behaves as auto here (its containing block's height depends on its content).
 * Returns null when the size is declared, else the axes to declare: ['width', 'height'], ['width'] or ['height'] (one
 * axis is declared and there is no ratio: the other, or an aspect-ratio).
 */
export function undeclaredImageSize(style, attributes, percentHeightAuto = false) {
  const dynamic = key => Boolean(style.$dynamic?.some(d => d.property === key));
  const authored = key => Boolean(style.$sources?.[key]);
  const axis = (key, attribute, percentAuto) => {
    if (dynamic(key)) return true;
    const value = style[key];
    if (authored(key) || String(value ?? 'auto') !== 'auto') return definiteSize(value) && !(percentAuto && String(value).includes('%'));
    return attribute !== undefined;
  };
  const width = axis('inline-size', attributes?.width, false);
  const height = axis('block-size', attributes?.height, percentHeightAuto);
  if (width && height) return null;
  const pair = [attributes?.width, attributes?.height].every(v => v === 'dynamic' || (Number.isFinite(v) && v > 0));
  const ratio = dynamic('aspect-ratio') || String(style['aspect-ratio'] ?? 'auto') !== 'auto' || (!authored('aspect-ratio') && pair);
  if ((width || height) && ratio) return null;
  return width ? ['height'] : height ? ['width'] : ['width', 'height'];
}
