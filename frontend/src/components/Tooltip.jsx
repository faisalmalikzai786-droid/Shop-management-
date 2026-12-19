import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

const DEFAULT_DELAY = 400;
const GAP = 8;
const VIEWPORT_PAD = 8;

/**
 * Reusable app tooltip — dark pill with arrow, delay, focus + hover,
 * and viewport-aware placement. Prefer for icon-only controls.
 *
 * @param {object} props
 * @param {import('react').ReactElement} props.children Single focusable element
 * @param {string} props.content Tooltip text
 * @param {'top'|'bottom'|'left'|'right'} [props.side='top'] Preferred side
 * @param {number} [props.delay=400] Hover/focus delay in ms
 * @param {boolean} [props.disabled=false] Skip tooltip (e.g. sidebar expanded)
 */
function Tooltip({
  children,
  content,
  side = 'top',
  delay = DEFAULT_DELAY,
  disabled = false,
}) {
  const tooltipId = useId();
  const triggerRef = useRef(null);
  const tipRef = useRef(null);
  const showTimer = useRef(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({
    top: 0,
    left: 0,
    placement: side,
  });

  const clearTimer = () => {
    if (showTimer.current) {
      window.clearTimeout(showTimer.current);
      showTimer.current = null;
    }
  };

  const hide = useCallback(() => {
    clearTimer();
    setOpen(false);
  }, []);

  const measure = useCallback(
    (preferred = side) => {
      const trigger = triggerRef.current;
      const tip = tipRef.current;
      if (!trigger || !tip) return;

      const t = trigger.getBoundingClientRect();
      const tipRect = tip.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      const placements = {
        top: {
          top: t.top - tipRect.height - GAP,
          left: t.left + t.width / 2 - tipRect.width / 2,
        },
        bottom: {
          top: t.bottom + GAP,
          left: t.left + t.width / 2 - tipRect.width / 2,
        },
        left: {
          top: t.top + t.height / 2 - tipRect.height / 2,
          left: t.left - tipRect.width - GAP,
        },
        right: {
          top: t.top + t.height / 2 - tipRect.height / 2,
          left: t.right + GAP,
        },
      };

      const order = [
        preferred,
        ...['top', 'bottom', 'right', 'left'].filter((p) => p !== preferred),
      ];

      let chosen = preferred;
      let pos = placements[preferred];

      const fits = (p, box) => {
        if (p === 'top') return box.top >= VIEWPORT_PAD;
        if (p === 'bottom') return box.top + tipRect.height <= vh - VIEWPORT_PAD;
        if (p === 'left') return box.left >= VIEWPORT_PAD;
        if (p === 'right') return box.left + tipRect.width <= vw - VIEWPORT_PAD;
        return true;
      };

      for (const p of order) {
        const candidate = placements[p];
        if (fits(p, candidate)) {
          chosen = p;
          pos = candidate;
          break;
        }
      }

      // Clamp horizontally / vertically so the tip stays on-screen
      const left = Math.min(
        Math.max(pos.left, VIEWPORT_PAD),
        vw - tipRect.width - VIEWPORT_PAD
      );
      const top = Math.min(
        Math.max(pos.top, VIEWPORT_PAD),
        vh - tipRect.height - VIEWPORT_PAD
      );

      setCoords({ top, left, placement: chosen });
    },
    [side]
  );

  const show = useCallback(() => {
    if (disabled || !content) return;
    clearTimer();
    showTimer.current = window.setTimeout(() => {
      setOpen(true);
    }, delay);
  }, [content, delay, disabled]);

  useEffect(() => {
    if (!open) return undefined;
    const frame = window.requestAnimationFrame(() => measure(side));
    const onScroll = () => measure(side);
    const onResize = () => measure(side);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, measure, side]);

  useEffect(() => () => clearTimer(), []);

  useEffect(() => {
    if (disabled) hide();
  }, [disabled, hide]);

  if (!isValidElement(children)) {
    return children;
  }

  if (disabled || !content) {
    return children;
  }

  const childProps = {
    ref: (node) => {
      triggerRef.current = node;
      const { ref } = children;
      if (typeof ref === 'function') ref(node);
      else if (ref && typeof ref === 'object') ref.current = node;
    },
    'aria-describedby': open ? tooltipId : undefined,
    onMouseEnter: (event) => {
      children.props.onMouseEnter?.(event);
      show();
    },
    onMouseLeave: (event) => {
      children.props.onMouseLeave?.(event);
      hide();
    },
    onFocus: (event) => {
      children.props.onFocus?.(event);
      show();
    },
    onBlur: (event) => {
      children.props.onBlur?.(event);
      hide();
    },
  };

  return (
    <>
      {cloneElement(children, childProps)}
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={tipRef}
              id={tooltipId}
              role="tooltip"
              className={`app-tooltip app-tooltip--${coords.placement}`}
              style={{ top: coords.top, left: coords.left }}
            >
              {content}
            </div>,
            document.body
          )
        : null}
    </>
  );
}

export default Tooltip;
