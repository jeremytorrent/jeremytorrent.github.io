import { displayTitle } from './types.ts';
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Minus, Plus, Search, X } from 'lucide-react';
import type { Entry } from './types';
import type { Discovery } from './discovery';
import './mindmap.css';

type Props = {
  items: Entry[];
  discovery: Discovery;
  focus: string;
  onFocus: (id: string) => void;
  go: (id: string) => void;
};

type Branch = {
  id: string;
  label: string;
  count?: number;
  item?: Entry;
  kind: 'group' | 'manual' | 'near';
  why: string;
};

const order = new Intl.Collator('en-US', { numeric: true, sensitivity: 'base' });
const clean = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const domainId = (domain: string) => 'domain:' + domain;
const domainName = (domain: string) => domain || 'Unclassified';
const byline = (item: Entry) => {
  const names = item.authors.split(' · ');
  const first = names[0]?.split(',')[0]?.trim() ?? '';
  return [item.year, first && first + (names.length > 1 ? ' et al.' : '')].filter(Boolean).join(' · ');
};
const quantity = (n: number) => n.toLocaleString('en-US') + (n === 1 ? ' card' : ' cards');

// Use equal-height rows instead of a force simulation so importing a new article never
// makes labels collide. The narrow layout turns the central node into a tree root.
function positions(width: number, count: number, overview: boolean, article: boolean) {
  const narrow = width < 625;
  const single = width < 430;
  const margin = narrow ? 11 : 16;
  const nodeH = overview ? 51 : article ? 115 : 94;
  const gap = overview ? 8 : 14;
  const rows = single ? count : Math.ceil(count / 2);
  const treeHeight = Math.max(0, rows * (nodeH + gap) - gap);
  const rootW = narrow ? width - 2 * margin : Math.min(228, width * 0.26);
  const rootH = article ? 184 : overview ? 108 : 128;
  const nodeW = single
    ? width - margin - 38
    : narrow
      ? (width - margin * 2 - 36) / 2
      : Math.min(272, (width - 2 * margin - rootW) * 0.43);
  const height = (narrow ? rootH + 26 + treeHeight : Math.max(rootH + 64, treeHeight)) + 2 * margin;
  const cx = width / 2;
  const trunk = single ? 24 : cx;
  const rootTop = narrow ? margin : (height - rootH) / 2;
  const slots = Array.from({ length: count }, (_, index) => {
    const right = single || index % 2 === 1;
    const row = single ? index : Math.floor(index / 2);
    const top = (narrow ? margin + rootH + 26 : (height - treeHeight) / 2) + row * (nodeH + gap);
    const left = right ? width - margin - nodeW : margin;
    const x = right ? left : left + nodeW;
    const y = top + nodeH / 2;
    const origin = cx + (right ? 1 : -1) * (rootW / 2);
    const bend = (origin + x) / 2;
    const path = narrow
      ? 'M ' + trunk + ' ' + (y - 10) + ' Q ' + trunk + ' ' + y + ' ' + x + ' ' + y
      : 'M ' +
        origin +
        ' ' +
        height / 2 +
        ' C ' +
        bend +
        ' ' +
        height / 2 +
        ' ' +
        bend +
        ' ' +
        y +
        ' ' +
        x +
        ' ' +
        y;
    return { path, x, y, style: { top, left, width: nodeW, height: nodeH } };
  });
  const spine =
    narrow && count ? 'M ' + trunk + ' ' + (margin + rootH) + ' V ' + (slots[count - 1]!.y - 10) : '';
  return {
    width,
    height,
    root: { top: rootTop, left: cx - rootW / 2, width: rootW, height: rootH },
    slots,
    spine,
  };
}

function FindNode({ items, pick }: { items: Entry[]; pick: (id: string) => void }) {
  const [query, type] = useState('');
  const [limit, show] = useState(10);
  const tokens = clean(query).split(' ').filter(Boolean);
  const hits = tokens.length
    ? items.filter((item) => {
        const s = clean(
          [
            displayTitle(item),
            item.title,
            item.authors,
            item.year,
            ...item.links.map((l) => l.url),
          ].join(' '),
        );
        return tokens.every((t) => s.includes(t));
      })
    : [];
  function reset() {
    type('');
    show(10);
  }
  return (
    <div className="mm-search">
      <div className="find">
        <Search aria-hidden="true" />
        <input
          type="search"
          aria-label="Center the map on a card"
          placeholder="Search by title, author, or DOI…"
          value={query}
          onChange={(e) => {
            type(e.currentTarget.value);
            show(10);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') reset();
            if (e.key === 'Enter' && hits.length === 1) {
              reset();
              pick(hits[0]!.id);
            }
          }}
        />
        {query && (
          <button type="button" aria-label="Clear search" onClick={reset}>
            <X />
          </button>
        )}
      </div>
      {tokens.length > 0 && (
        <div className="mm-hits">
          <p role="status">{hits.length ? quantity(hits.length) : 'No cards found.'}</p>
          {hits.slice(0, limit).map((item) => (
            <button
              key={item.id}
              onClick={() => {
                reset();
                pick(item.id);
              }}
            >
              <span>
                {displayTitle(item)}
                <small>{[byline(item), domainName(item.domain)].filter(Boolean).join(' · ')}</small>
              </span>
              <ArrowRight aria-hidden="true" />
            </button>
          ))}
          {hits.length > limit && <button onClick={() => show(limit + 20)}>Show more</button>}
        </div>
      )}
    </div>
  );
}

export default function MindMap({ items, discovery, focus, onFocus, go }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, resize] = useState(820);
  const [scale, zoom] = useState(1);
  const [pages, setPages] = useState<Record<string, number>>({});
  const [manualOnly, filter] = useState(false);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const viewport = useRef<{ x: number; y: number } | null>(null);

  const groups = useMemo(() => {
    const result = new Map<string, Entry[]>();
    for (const item of items) {
      const key = domainId(item.domain);
      if (!result.has(key)) result.set(key, []);
      result.get(key)!.push(item);
    }
    return result;
  }, [items]);
  const current = items.find((item) => item.id === focus);
  const group = groups.get(focus);
  const overview = !current && !group;
  const topic = current?.domain ?? group?.[0]?.domain ?? '';
  const title = current ? displayTitle(current) : group ? domainName(topic) : 'Library';
  const branches = useMemo<Branch[]>(() => {
    if (current) {
      const linked = new Set(current.related);
      for (const item of items) if (item.related.includes(current.id)) linked.add(item.id);
      return discovery.neighbors(current.id, linked.size + 24).map(({ item, manual, reasons }) => ({
        id: item.id,
        label: displayTitle(item),
        item,
        kind: manual ? 'manual' : 'near',
        why: reasons.join(' · ') || (manual ? 'Manual link' : 'Shared topics'),
      }));
    }
    if (group) {
      return [...group]
        .sort((a, b) => order.compare(b.year, a.year) || order.compare(displayTitle(a), displayTitle(b)))
        .map((item) => ({ id: item.id, label: displayTitle(item), item, kind: 'group', why: '' }));
    }
    return [...groups]
      .map(([id, members]) => ({
        id,
        label: domainName(members[0]!.domain),
        count: members.length,
        kind: 'group' as const,
        why: '',
      }))
      .sort((a, b) => b.count - a.count || order.compare(a.label, b.label));
  }, [current, items, group, discovery, groups]);
  const manual = branches.filter((b) => b.kind === 'manual');
  const restricted = !!current && manualOnly && manual.length > 0;
  const nodes = restricted ? manual : branches;
  const capacity = overview ? (width < 430 ? 9 : width < 625 ? 14 : 22) : width < 430 ? 5 : 8;
  const pageCount = Math.max(1, Math.ceil(nodes.length / capacity));
  const pageKey = (restricted ? 'manual:' : 'all:') + focus;
  const page = Math.min(pages[pageKey] ?? 0, pageCount - 1);
  const visible = nodes.slice(page * capacity, (page + 1) * capacity);
  const layout = positions(width, visible.length, overview, !!current);

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    function measure() {
      if (element?.clientWidth) resize(element.clientWidth);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    filter(false);
    zoom(1);
    drag.current = null;
    viewport.current = null;
    frame.current?.scrollTo(0, 0);
  }, [focus]);
  useLayoutEffect(() => {
    const box = frame.current;
    if (!box) return;
    const center = viewport.current ?? {
      x: layout.width / 2,
      y: width < 625 ? 0 : layout.height / 2,
    };
    box.scrollTo(center.x * scale - box.clientWidth / 2, center.y * scale - box.clientHeight / 2);
    viewport.current = null;
  }, [scale, page, restricted, width, layout.height, layout.width]);

  function changeZoom(next: number) {
    const box = frame.current;
    if (box && next !== 1) {
      viewport.current = {
        x: (box.scrollLeft + box.clientWidth / 2) / scale,
        y: (box.scrollTop + box.clientHeight / 2) / scale,
      };
    }
    zoom(next);
  }
  function begin(e: PointerEvent<HTMLDivElement>) {
    drag.current = null;
    if (scale <= 1 || e.pointerType === 'touch' || e.button !== 0) return;
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      left: e.currentTarget.scrollLeft,
      top: e.currentTarget.scrollTop,
      moved: false,
    };
  }
  function pan(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || e.buttons !== 1 || e.pointerType === 'touch') return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId);
    d.moved = true;
    e.currentTarget.scrollTo(d.left - dx, d.top - dy);
  }

  const controls = pageCount > 1 && (
    <div className="mm-pages">
      <button
        aria-label="Previous page"
        disabled={!page}
        onClick={() => setPages({ ...pages, [pageKey]: page - 1 })}
      >
        <ChevronLeft />
      </button>
      <span aria-live="polite">
        {page + 1} / {pageCount}
      </span>
      <button
        aria-label="Next page"
        disabled={page === pageCount - 1}
        onClick={() => setPages({ ...pages, [pageKey]: page + 1 })}
      >
        <ChevronRight />
      </button>
    </div>
  );

  return (
    <section className="mm" aria-label="Mind map">
      <FindNode items={items} pick={onFocus} />
      <div className="mm-bar">
        <nav aria-label="Map navigation">
          <button disabled={overview} onClick={() => onFocus('')}>
            All domains
          </button>
          {!overview && (
            <>
              <ChevronRight aria-hidden="true" />
              <button disabled={!!group} onClick={() => onFocus(domainId(topic))}>
                {domainName(topic)}
              </button>
            </>
          )}
        </nav>
        <div className="mm-zoom" role="group" aria-label="Zoom">
          <button disabled={scale <= 0.5} aria-label="Zoom out" onClick={() => changeZoom(scale - 0.25)}>
            <Minus />
          </button>
          <button title="Reset zoom" aria-label="Reset zoom" onClick={() => changeZoom(1)}>
            {Math.round(100 * scale)}%
          </button>
          <button disabled={scale >= 2.5} aria-label="Zoom in" onClick={() => changeZoom(scale + 0.25)}>
            <Plus />
          </button>
        </div>
      </div>
      {current && (
        <div className="mm-active">
          <div>
            <h2>{displayTitle(current)}</h2>
            <p>{byline(current)}</p>
          </div>
          <button className="basic" onClick={() => go(current.id)}>
            <BookOpen />
            Open card
          </button>
        </div>
      )}
      <div className="mm-info">
        {current ? (
          <div className="mm-key">
            <span>
              <i />
              Manual links
            </span>
            <span>
              <i />
              Shared topics
            </span>
            {manual.length > 0 && (
              <button aria-pressed={restricted} onClick={() => filter(!restricted)}>
                {restricted ? 'Include suggestions' : 'My links only'}
              </button>
            )}
          </div>
        ) : (
          <span>
            {overview
              ? 'Choose a domain to explore its cards.'
              : quantity(nodes.length) + ' · Newest first'}
          </span>
        )}
        {controls}
      </div>
      <div
        className="mm-frame"
        ref={frame}
        tabIndex={scale > 1 ? 0 : -1}
        aria-label="Interactive mind map"
        role="region"
        data-zoom={scale > 1}
        style={{ height: Math.ceil(layout.height * Math.min(1, scale)) + 2 }}
        onPointerDown={begin}
        onPointerMove={pan}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onClickCapture={(e) => {
          if (e.detail && drag.current?.moved) e.stopPropagation();
          drag.current = null;
        }}
      >
        <div className="mm-plane" style={{ width: layout.width * scale, height: layout.height * scale }}>
          <div
            className="mm-tree"
            style={{ width, height: layout.height, transform: 'scale(' + scale + ')' }}
          >
            <svg className="mm-lines" aria-hidden="true" viewBox={'0 0 ' + width + ' ' + layout.height}>
              {layout.spine && <path className="mm-group" d={layout.spine} />}
              {visible.map((node, i) => {
                const pos = layout.slots[i]!;
                return (
                  <g key={node.id} className={'mm-' + node.kind}>
                    <path d={pos.path} />
                    <circle cx={pos.x} cy={pos.y} r="3" />
                  </g>
                );
              })}
            </svg>
            <div className="mm-hub" style={layout.root}>
              <small>
                {overview
                  ? groups.size.toLocaleString('en-US') + (groups.size === 1 ? ' domain' : ' domains')
                  : current
                    ? byline(current) || current.kind
                    : 'Domain'}
              </small>
              <strong>{title}</strong>
              {current ? (
                <button onClick={() => go(current.id)}>
                  Open <ArrowRight />
                </button>
              ) : (
                <span>{quantity(group?.length ?? items.length)}</span>
              )}
            </div>
            {visible.map((node, i) => {
              const meta = node.item && byline(node.item);
              return (
                <button
                  key={node.id}
                  className={'mm-node mm-' + node.kind}
                  style={layout.slots[i]!.style}
                  onClick={() => onFocus(node.id)}
                  title={[node.label, meta, node.why].filter(Boolean).join(' · ')}
                >
                  {meta && <small>{meta}</small>}
                  <strong>{node.label}</strong>
                  {node.count !== undefined && <b>{node.count.toLocaleString('en-US')}</b>}
                  {node.why && <span>{node.why}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {current && !branches.length && (
        <p className="mm-note">
          No connections found. You can link this card to another one in the editor.
        </p>
      )}
      {current && !!branches.length && (
        <>
          {visible.some((node) => node.kind === 'near') && (
            <p className="mm-note">
              Dotted lines show shared terms or topics. To verify a citation, check the article’s
              reference list.
            </p>
          )}
          <details className="mm-detail">
            <summary>Show full titles and connections on this page</summary>
            {visible.map((node) => (
              <div key={node.id}>
                <button onClick={() => onFocus(node.id)}>
                  {node.label}
                  <small>{node.why}</small>
                </button>
                <button className="round" aria-label={'Open ' + node.label} onClick={() => go(node.id)}>
                  <BookOpen />
                </button>
              </div>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
