(function () {
  'use strict';

  const IS_DEV = false;
  const equalFn = (a, b) => a === b;
  const $TRACK = Symbol("solid-track");
  const signalOptions = {
    equals: equalFn
  };
  let runEffects = runQueue;
  const STALE = 1;
  const PENDING = 2;
  const UNOWNED = {
    owned: null,
    cleanups: null,
    context: null,
    owner: null
  };
  const NO_INIT = {};
  var Owner = null;
  let Transition = null;
  let ExternalSourceConfig = null;
  let Listener = null;
  let Updates = null;
  let Effects = null;
  let ExecCount = 0;
  function createRoot(fn, detachedOwner) {
    const listener = Listener,
      owner = Owner,
      unowned = fn.length === 0,
      current = detachedOwner === undefined ? owner : detachedOwner,
      root = unowned ? UNOWNED : {
        owned: null,
        cleanups: null,
        context: current ? current.context : null,
        owner: current
      },
      updateFn = unowned ? fn : () => fn(() => untrack(() => cleanNode(root)));
    Owner = root;
    Listener = null;
    try {
      return runUpdates(updateFn, true);
    } finally {
      Listener = listener;
      Owner = owner;
    }
  }
  function createSignal(value, options) {
    options = options ? Object.assign({}, signalOptions, options) : signalOptions;
    const s = {
      value,
      observers: null,
      observerSlots: null,
      comparator: options.equals || undefined
    };
    const setter = value => {
      if (typeof value === "function") {
        value = value(s.value);
      }
      return writeSignal(s, value);
    };
    return [readSignal.bind(s), setter];
  }
  function createComputed(fn, value, options) {
    const c = createComputation(fn, value, true, STALE);
    updateComputation(c);
  }
  function createRenderEffect(fn, value, options) {
    const c = createComputation(fn, value, false, STALE);
    updateComputation(c);
  }
  function createMemo(fn, value, options) {
    options = options ? Object.assign({}, signalOptions, options) : signalOptions;
    const c = createComputation(fn, value, true, 0);
    c.observers = null;
    c.observerSlots = null;
    c.comparator = options.equals || undefined;
    updateComputation(c);
    return readSignal.bind(c);
  }
  function isPromise(v) {
    return v && typeof v === "object" && "then" in v;
  }
  function createResource(pSource, pFetcher, pOptions) {
    let source;
    let fetcher;
    let options;
    if (typeof pFetcher === "function") {
      source = pSource;
      fetcher = pFetcher;
      options = {};
    } else {
      source = true;
      fetcher = pSource;
      options = pFetcher || {};
    }
    let pr = null,
      initP = NO_INIT,
      scheduled = false,
      resolved = "initialValue" in options,
      dynamic = typeof source === "function" && createMemo(source);
    const contexts = new Set(),
      [value, setValue] = (options.storage || createSignal)(options.initialValue),
      [error, setError] = createSignal(undefined),
      [track, trigger] = createSignal(undefined, {
        equals: false
      }),
      [state, setState] = createSignal(resolved ? "ready" : "unresolved");
    function loadEnd(p, v, error, key) {
      if (pr === p) {
        pr = null;
        key !== undefined && (resolved = true);
        if ((p === initP || v === initP) && options.onHydrated) queueMicrotask(() => options.onHydrated(key, {
          value: v
        }));
        initP = NO_INIT;
        completeLoad(v, error);
      }
      return v;
    }
    function completeLoad(v, err) {
      runUpdates(() => {
        if (err === undefined) setValue(() => v);
        setState(err !== undefined ? "errored" : resolved ? "ready" : "unresolved");
        setError(err);
        for (const c of contexts.keys()) c.decrement();
        contexts.clear();
      }, false);
    }
    function read() {
      const c = SuspenseContext,
        v = value(),
        err = error();
      if (err !== undefined && !pr) throw err;
      if (Listener && !Listener.user && c) ;
      return v;
    }
    function load(refetching = true) {
      if (refetching !== false && scheduled) return;
      scheduled = false;
      const lookup = dynamic ? dynamic() : source;
      if (lookup == null || lookup === false) {
        loadEnd(pr, untrack(value));
        return;
      }
      let error;
      const p = initP !== NO_INIT ? initP : untrack(() => {
        try {
          return fetcher(lookup, {
            value: value(),
            refetching
          });
        } catch (fetcherError) {
          error = fetcherError;
        }
      });
      if (error !== undefined) {
        loadEnd(pr, undefined, castError(error), lookup);
        return;
      } else if (!isPromise(p)) {
        loadEnd(pr, p, undefined, lookup);
        return p;
      }
      pr = p;
      if ("v" in p) {
        if (p.s === 1) loadEnd(pr, p.v, undefined, lookup);else loadEnd(pr, undefined, castError(p.v), lookup);
        return p;
      }
      scheduled = true;
      queueMicrotask(() => scheduled = false);
      runUpdates(() => {
        setState(resolved ? "refreshing" : "pending");
        trigger();
      }, false);
      return p.then(v => loadEnd(p, v, undefined, lookup), e => loadEnd(p, undefined, castError(e), lookup));
    }
    Object.defineProperties(read, {
      state: {
        get: () => state()
      },
      error: {
        get: () => error()
      },
      loading: {
        get() {
          const s = state();
          return s === "pending" || s === "refreshing";
        }
      },
      latest: {
        get() {
          if (!resolved) return read();
          const err = error();
          if (err && !pr) throw err;
          return value();
        }
      }
    });
    let owner = Owner;
    if (dynamic) createComputed(() => (owner = Owner, load(false)));else load(false);
    return [read, {
      refetch: info => runWithOwner(owner, () => load(info)),
      mutate: setValue
    }];
  }
  function untrack(fn) {
    if (Listener === null) return fn();
    const listener = Listener;
    Listener = null;
    try {
      if (ExternalSourceConfig) ;
      return fn();
    } finally {
      Listener = listener;
    }
  }
  function onCleanup(fn) {
    if (Owner === null) ;else if (Owner.cleanups === null) Owner.cleanups = [fn];else Owner.cleanups.push(fn);
    return fn;
  }
  function runWithOwner(o, fn) {
    const prev = Owner;
    const prevListener = Listener;
    Owner = o;
    Listener = null;
    try {
      return runUpdates(fn, true);
    } catch (err) {
      handleError(err);
    } finally {
      Owner = prev;
      Listener = prevListener;
    }
  }
  const [transPending, setTransPending] = /*@__PURE__*/createSignal(false);
  function children(fn) {
    const children = createMemo(fn);
    const memo = createMemo(() => resolveChildren(children()));
    memo.toArray = () => {
      const c = memo();
      return Array.isArray(c) ? c : c != null ? [c] : [];
    };
    return memo;
  }
  let SuspenseContext;
  function readSignal() {
    if (this.sources && (this.state)) {
      if ((this.state) === STALE) updateComputation(this);else {
        const updates = Updates;
        Updates = null;
        runUpdates(() => lookUpstream(this), false);
        Updates = updates;
      }
    }
    if (Listener) {
      const sSlot = this.observers ? this.observers.length : 0;
      if (!Listener.sources) {
        Listener.sources = [this];
        Listener.sourceSlots = [sSlot];
      } else {
        Listener.sources.push(this);
        Listener.sourceSlots.push(sSlot);
      }
      if (!this.observers) {
        this.observers = [Listener];
        this.observerSlots = [Listener.sources.length - 1];
      } else {
        this.observers.push(Listener);
        this.observerSlots.push(Listener.sources.length - 1);
      }
    }
    return this.value;
  }
  function writeSignal(node, value, isComp) {
    let current = node.value;
    if (!node.comparator || !node.comparator(current, value)) {
      node.value = value;
      if (node.observers && node.observers.length) {
        runUpdates(() => {
          for (let i = 0; i < node.observers.length; i += 1) {
            const o = node.observers[i];
            const TransitionRunning = Transition && Transition.running;
            if (TransitionRunning && Transition.disposed.has(o)) ;
            if (TransitionRunning ? !o.tState : !o.state) {
              if (o.pure) Updates.push(o);else Effects.push(o);
              if (o.observers) markDownstream(o);
            }
            if (!TransitionRunning) o.state = STALE;
          }
          if (Updates.length > 10e5) {
            Updates = [];
            if (IS_DEV) ;
            throw new Error();
          }
        }, false);
      }
    }
    return value;
  }
  function updateComputation(node) {
    if (!node.fn) return;
    cleanNode(node);
    const time = ExecCount;
    runComputation(node, node.value, time);
  }
  function runComputation(node, value, time) {
    let nextValue;
    const owner = Owner,
      listener = Listener;
    Listener = Owner = node;
    try {
      nextValue = node.fn(value);
    } catch (err) {
      if (node.pure) {
        {
          node.state = STALE;
          node.owned && node.owned.forEach(cleanNode);
          node.owned = null;
        }
      }
      node.updatedAt = time + 1;
      return handleError(err);
    } finally {
      Listener = listener;
      Owner = owner;
    }
    if (!node.updatedAt || node.updatedAt <= time) {
      if (node.updatedAt != null && "observers" in node) {
        writeSignal(node, nextValue);
      } else node.value = nextValue;
      node.updatedAt = time;
    }
  }
  function createComputation(fn, init, pure, state = STALE, options) {
    const c = {
      fn,
      state: state,
      updatedAt: null,
      owned: null,
      sources: null,
      sourceSlots: null,
      cleanups: null,
      value: init,
      owner: Owner,
      context: Owner ? Owner.context : null,
      pure
    };
    if (Owner === null) ;else if (Owner !== UNOWNED) {
      {
        if (!Owner.owned) Owner.owned = [c];else Owner.owned.push(c);
      }
    }
    return c;
  }
  function runTop(node) {
    if ((node.state) === 0) return;
    if ((node.state) === PENDING) return lookUpstream(node);
    if (node.suspense && untrack(node.suspense.inFallback)) return node.suspense.effects.push(node);
    const ancestors = [node];
    while ((node = node.owner) && (!node.updatedAt || node.updatedAt < ExecCount)) {
      if (node.state) ancestors.push(node);
    }
    for (let i = ancestors.length - 1; i >= 0; i--) {
      node = ancestors[i];
      if ((node.state) === STALE) {
        updateComputation(node);
      } else if ((node.state) === PENDING) {
        const updates = Updates;
        Updates = null;
        runUpdates(() => lookUpstream(node, ancestors[0]), false);
        Updates = updates;
      }
    }
  }
  function runUpdates(fn, init) {
    if (Updates) return fn();
    let wait = false;
    if (!init) Updates = [];
    if (Effects) wait = true;else Effects = [];
    ExecCount++;
    try {
      const res = fn();
      completeUpdates(wait);
      return res;
    } catch (err) {
      if (!wait) Effects = null;
      Updates = null;
      handleError(err);
    }
  }
  function completeUpdates(wait) {
    if (Updates) {
      runQueue(Updates);
      Updates = null;
    }
    if (wait) return;
    const e = Effects;
    Effects = null;
    if (e.length) runUpdates(() => runEffects(e), false);
  }
  function runQueue(queue) {
    for (let i = 0; i < queue.length; i++) runTop(queue[i]);
  }
  function lookUpstream(node, ignore) {
    node.state = 0;
    for (let i = 0; i < node.sources.length; i += 1) {
      const source = node.sources[i];
      if (source.sources) {
        const state = source.state;
        if (state === STALE) {
          if (source !== ignore && (!source.updatedAt || source.updatedAt < ExecCount)) runTop(source);
        } else if (state === PENDING) lookUpstream(source, ignore);
      }
    }
  }
  function markDownstream(node) {
    for (let i = 0; i < node.observers.length; i += 1) {
      const o = node.observers[i];
      if (!o.state) {
        o.state = PENDING;
        if (o.pure) Updates.push(o);else Effects.push(o);
        o.observers && markDownstream(o);
      }
    }
  }
  function cleanNode(node) {
    let i;
    if (node.sources) {
      while (node.sources.length) {
        const source = node.sources.pop(),
          index = node.sourceSlots.pop(),
          obs = source.observers;
        if (obs && obs.length) {
          const n = obs.pop(),
            s = source.observerSlots.pop();
          if (index < obs.length) {
            n.sourceSlots[s] = index;
            obs[index] = n;
            source.observerSlots[index] = s;
          }
        }
      }
    }
    if (node.tOwned) {
      for (i = node.tOwned.length - 1; i >= 0; i--) cleanNode(node.tOwned[i]);
      delete node.tOwned;
    }
    if (node.owned) {
      for (i = node.owned.length - 1; i >= 0; i--) cleanNode(node.owned[i]);
      node.owned = null;
    }
    if (node.cleanups) {
      for (i = node.cleanups.length - 1; i >= 0; i--) node.cleanups[i]();
      node.cleanups = null;
    }
    node.state = 0;
  }
  function castError(err) {
    if (err instanceof Error) return err;
    return new Error(typeof err === "string" ? err : "Unknown error", {
      cause: err
    });
  }
  function handleError(err, owner = Owner) {
    const error = castError(err);
    throw error;
  }
  function resolveChildren(children) {
    if (typeof children === "function" && !children.length) return resolveChildren(children());
    if (Array.isArray(children)) {
      const results = [];
      for (let i = 0; i < children.length; i++) {
        const result = resolveChildren(children[i]);
        Array.isArray(result) ? results.push.apply(results, result) : results.push(result);
      }
      return results;
    }
    return children;
  }
  const FALLBACK = Symbol("fallback");
  function dispose(d) {
    for (let i = 0; i < d.length; i++) d[i]();
  }
  function mapArray(list, mapFn, options = {}) {
    let items = [],
      mapped = [],
      disposers = [],
      len = 0,
      indexes = mapFn.length > 1 ? [] : null;
    onCleanup(() => dispose(disposers));
    return () => {
      let newItems = list() || [],
        newLen = newItems.length,
        i,
        j;
      newItems[$TRACK];
      return untrack(() => {
        let newIndices, newIndicesNext, temp, tempdisposers, tempIndexes, start, end, newEnd, item;
        if (newLen === 0) {
          if (len !== 0) {
            dispose(disposers);
            disposers = [];
            items = [];
            mapped = [];
            len = 0;
            indexes && (indexes = []);
          }
          if (options.fallback) {
            items = [FALLBACK];
            mapped[0] = createRoot(disposer => {
              disposers[0] = disposer;
              return options.fallback();
            });
            len = 1;
          }
        } else if (len === 0) {
          mapped = new Array(newLen);
          for (j = 0; j < newLen; j++) {
            items[j] = newItems[j];
            mapped[j] = createRoot(mapper);
          }
          len = newLen;
        } else {
          temp = new Array(newLen);
          tempdisposers = new Array(newLen);
          indexes && (tempIndexes = new Array(newLen));
          for (start = 0, end = Math.min(len, newLen); start < end && items[start] === newItems[start]; start++);
          for (end = len - 1, newEnd = newLen - 1; end >= start && newEnd >= start && items[end] === newItems[newEnd]; end--, newEnd--) {
            temp[newEnd] = mapped[end];
            tempdisposers[newEnd] = disposers[end];
            indexes && (tempIndexes[newEnd] = indexes[end]);
          }
          newIndices = new Map();
          newIndicesNext = new Array(newEnd + 1);
          for (j = newEnd; j >= start; j--) {
            item = newItems[j];
            i = newIndices.get(item);
            newIndicesNext[j] = i === undefined ? -1 : i;
            newIndices.set(item, j);
          }
          for (i = start; i <= end; i++) {
            item = items[i];
            j = newIndices.get(item);
            if (j !== undefined && j !== -1) {
              temp[j] = mapped[i];
              tempdisposers[j] = disposers[i];
              indexes && (tempIndexes[j] = indexes[i]);
              j = newIndicesNext[j];
              newIndices.set(item, j);
            } else disposers[i]();
          }
          for (j = start; j < newLen; j++) {
            if (j in temp) {
              mapped[j] = temp[j];
              disposers[j] = tempdisposers[j];
              if (indexes) {
                indexes[j] = tempIndexes[j];
                indexes[j](j);
              }
            } else mapped[j] = createRoot(mapper);
          }
          mapped = mapped.slice(0, len = newLen);
          items = newItems.slice(0);
        }
        return mapped;
      });
      function mapper(disposer) {
        disposers[j] = disposer;
        if (indexes) {
          const [s, set] = createSignal(j);
          indexes[j] = set;
          return mapFn(newItems[j], s);
        }
        return mapFn(newItems[j]);
      }
    };
  }
  function createComponent(Comp, props) {
    return untrack(() => Comp(props || {}));
  }
  const narrowedError = name => `Stale read from <${name}>.`;
  function For(props) {
    const fallback = "fallback" in props && {
      fallback: () => props.fallback
    };
    return createMemo(mapArray(() => props.each, props.children, fallback || undefined));
  }
  function Show(props) {
    const keyed = props.keyed;
    const conditionValue = createMemo(() => props.when, undefined, undefined);
    const condition = keyed ? conditionValue : createMemo(conditionValue, undefined, {
      equals: (a, b) => !a === !b
    });
    return createMemo(() => {
      const c = condition();
      if (c) {
        const child = props.children;
        const fn = typeof child === "function" && child.length > 0;
        return fn ? untrack(() => child(keyed ? c : () => {
          if (!untrack(condition)) throw narrowedError("Show");
          return conditionValue();
        })) : child;
      }
      return props.fallback;
    }, undefined, undefined);
  }
  function Switch(props) {
    const chs = children(() => props.children);
    const switchFunc = createMemo(() => {
      const ch = chs();
      const mps = Array.isArray(ch) ? ch : [ch];
      let func = () => undefined;
      for (let i = 0; i < mps.length; i++) {
        const index = i;
        const mp = mps[i];
        const prevFunc = func;
        const conditionValue = createMemo(() => prevFunc() ? undefined : mp.when, undefined, undefined);
        const condition = mp.keyed ? conditionValue : createMemo(conditionValue, undefined, {
          equals: (a, b) => !a === !b
        });
        func = () => prevFunc() || (condition() ? [index, conditionValue, mp] : undefined);
      }
      return func;
    });
    return createMemo(() => {
      const sel = switchFunc()();
      if (!sel) return props.fallback;
      const [index, conditionValue, mp] = sel;
      const child = mp.children;
      const fn = typeof child === "function" && child.length > 0;
      return fn ? untrack(() => child(mp.keyed ? conditionValue() : () => {
        if (untrack(switchFunc)()?.[0] !== index) throw narrowedError("Match");
        return conditionValue();
      })) : child;
    }, undefined, undefined);
  }
  function Match(props) {
    return props;
  }

  const memo = fn => createMemo(() => fn());
  function reconcileArrays(parentNode, a, b) {
    let bLength = b.length,
      aEnd = a.length,
      bEnd = bLength,
      aStart = 0,
      bStart = 0,
      after = a[aEnd - 1].nextSibling,
      map = null;
    while (aStart < aEnd || bStart < bEnd) {
      if (a[aStart] === b[bStart]) {
        aStart++;
        bStart++;
        continue;
      }
      while (a[aEnd - 1] === b[bEnd - 1]) {
        aEnd--;
        bEnd--;
      }
      if (aEnd === aStart) {
        const node = bEnd < bLength ? bStart ? b[bStart - 1].nextSibling : b[bEnd - bStart] : after;
        while (bStart < bEnd) parentNode.insertBefore(b[bStart++], node);
      } else if (bEnd === bStart) {
        while (aStart < aEnd) {
          if (!map || !map.has(a[aStart])) a[aStart].remove();
          aStart++;
        }
      } else if (a[aStart] === b[bEnd - 1] && b[bStart] === a[aEnd - 1]) {
        const node = a[--aEnd].nextSibling;
        parentNode.insertBefore(b[bStart++], a[aStart++].nextSibling);
        parentNode.insertBefore(b[--bEnd], node);
        a[aEnd] = b[bEnd];
      } else {
        if (!map) {
          map = new Map();
          let i = bStart;
          while (i < bEnd) map.set(b[i], i++);
        }
        const index = map.get(a[aStart]);
        if (index != null) {
          if (bStart < index && index < bEnd) {
            let i = aStart,
              sequence = 1,
              t;
            while (++i < aEnd && i < bEnd) {
              if ((t = map.get(a[i])) == null || t !== index + sequence) break;
              sequence++;
            }
            if (sequence > index - bStart) {
              const node = a[aStart];
              while (bStart < index) parentNode.insertBefore(b[bStart++], node);
            } else parentNode.replaceChild(b[bStart++], a[aStart++]);
          } else aStart++;
        } else a[aStart++].remove();
      }
    }
  }
  const $$EVENTS = "_$DX_DELEGATE";
  function render(code, element, init, options = {}) {
    let disposer;
    createRoot(dispose => {
      disposer = dispose;
      element === document ? code() : insert(element, code(), element.firstChild ? null : undefined, init);
    }, options.owner);
    return () => {
      disposer();
      element.textContent = "";
    };
  }
  function template(html, isImportNode, isSVG, isMathML) {
    let node;
    const create = () => {
      const t = document.createElement("template");
      t.innerHTML = html;
      return t.content.firstChild;
    };
    const fn = () => (node || (node = create())).cloneNode(true);
    fn.cloneNode = fn;
    return fn;
  }
  function delegateEvents(eventNames, document = window.document) {
    const e = document[$$EVENTS] || (document[$$EVENTS] = new Set());
    for (let i = 0, l = eventNames.length; i < l; i++) {
      const name = eventNames[i];
      if (!e.has(name)) {
        e.add(name);
        document.addEventListener(name, eventHandler);
      }
    }
  }
  function setAttribute(node, name, value) {
    if (value == null) node.removeAttribute(name);else node.setAttribute(name, value);
  }
  function className(node, value) {
    if (value == null) node.removeAttribute("class");else node.className = value;
  }
  function addEventListener(node, name, handler, delegate) {
    {
      if (Array.isArray(handler)) {
        node[`$$${name}`] = handler[0];
        node[`$$${name}Data`] = handler[1];
      } else node[`$$${name}`] = handler;
    }
  }
  function insert(parent, accessor, marker, initial) {
    if (marker !== undefined && !initial) initial = [];
    if (typeof accessor !== "function") return insertExpression(parent, accessor, initial, marker);
    createRenderEffect(current => insertExpression(parent, accessor(), current, marker), initial);
  }
  function eventHandler(e) {
    let node = e.target;
    const key = `$$${e.type}`;
    const oriTarget = e.target;
    const oriCurrentTarget = e.currentTarget;
    const retarget = value => Object.defineProperty(e, "target", {
      configurable: true,
      value
    });
    const handleNode = () => {
      const handler = node[key];
      if (handler && !node.disabled) {
        const data = node[`${key}Data`];
        data !== undefined ? handler.call(node, data, e) : handler.call(node, e);
        if (e.cancelBubble) return;
      }
      node.host && typeof node.host !== "string" && !node.host._$host && node.contains(e.target) && retarget(node.host);
      return true;
    };
    const walkUpTree = () => {
      while (handleNode() && (node = node._$host || node.parentNode || node.host));
    };
    Object.defineProperty(e, "currentTarget", {
      configurable: true,
      get() {
        return node || document;
      }
    });
    if (e.composedPath) {
      const path = e.composedPath();
      retarget(path[0]);
      for (let i = 0; i < path.length - 2; i++) {
        node = path[i];
        if (!handleNode()) break;
        if (node._$host) {
          node = node._$host;
          walkUpTree();
          break;
        }
        if (node.parentNode === oriCurrentTarget) {
          break;
        }
      }
    } else walkUpTree();
    retarget(oriTarget);
  }
  function insertExpression(parent, value, current, marker, unwrapArray) {
    while (typeof current === "function") current = current();
    if (value === current) return current;
    const t = typeof value,
      multi = marker !== undefined;
    parent = multi && current[0] && current[0].parentNode || parent;
    if (t === "string" || t === "number") {
      if (t === "number") {
        value = value.toString();
        if (value === current) return current;
      }
      if (multi) {
        let node = current[0];
        if (node && node.nodeType === 3) {
          node.data !== value && (node.data = value);
        } else node = document.createTextNode(value);
        current = cleanChildren(parent, current, marker, node);
      } else {
        if (current !== "" && typeof current === "string") {
          current = parent.firstChild.data = value;
        } else current = parent.textContent = value;
      }
    } else if (value == null || t === "boolean") {
      current = cleanChildren(parent, current, marker);
    } else if (t === "function") {
      createRenderEffect(() => {
        let v = value();
        while (typeof v === "function") v = v();
        current = insertExpression(parent, v, current, marker);
      });
      return () => current;
    } else if (Array.isArray(value)) {
      const array = [];
      const currentArray = current && Array.isArray(current);
      if (normalizeIncomingArray(array, value, current, unwrapArray)) {
        createRenderEffect(() => current = insertExpression(parent, array, current, marker, true));
        return () => current;
      }
      if (array.length === 0) {
        current = cleanChildren(parent, current, marker);
        if (multi) return current;
      } else if (currentArray) {
        if (current.length === 0) {
          appendNodes(parent, array, marker);
        } else reconcileArrays(parent, current, array);
      } else {
        current && cleanChildren(parent);
        appendNodes(parent, array);
      }
      current = array;
    } else if (value.nodeType) {
      if (Array.isArray(current)) {
        if (multi) return current = cleanChildren(parent, current, marker, value);
        cleanChildren(parent, current, null, value);
      } else if (current == null || current === "" || !parent.firstChild) {
        parent.appendChild(value);
      } else parent.replaceChild(value, parent.firstChild);
      current = value;
    } else ;
    return current;
  }
  function normalizeIncomingArray(normalized, array, current, unwrap) {
    let dynamic = false;
    for (let i = 0, len = array.length; i < len; i++) {
      let item = array[i],
        prev = current && current[normalized.length],
        t;
      if (item == null || item === true || item === false) ;else if ((t = typeof item) === "object" && item.nodeType) {
        normalized.push(item);
      } else if (Array.isArray(item)) {
        dynamic = normalizeIncomingArray(normalized, item, prev) || dynamic;
      } else if (t === "function") {
        if (unwrap) {
          while (typeof item === "function") item = item();
          dynamic = normalizeIncomingArray(normalized, Array.isArray(item) ? item : [item], Array.isArray(prev) ? prev : [prev]) || dynamic;
        } else {
          normalized.push(item);
          dynamic = true;
        }
      } else {
        const value = String(item);
        if (prev && prev.nodeType === 3 && prev.data === value) normalized.push(prev);else normalized.push(document.createTextNode(value));
      }
    }
    return dynamic;
  }
  function appendNodes(parent, array, marker = null) {
    for (let i = 0, len = array.length; i < len; i++) parent.insertBefore(array[i], marker);
  }
  function cleanChildren(parent, current, marker, replacement) {
    if (marker === undefined) return parent.textContent = "";
    const node = replacement || document.createTextNode("");
    if (current.length) {
      let inserted = false;
      for (let i = current.length - 1; i >= 0; i--) {
        const el = current[i];
        if (node !== el) {
          const isParent = el.parentNode === parent;
          if (!inserted && !i) isParent ? parent.replaceChild(node, el) : parent.insertBefore(node, marker);else isParent && el.remove();
        } else inserted = true;
      }
    } else parent.insertBefore(node, marker);
    return [node];
  }

  var _tmpl$$6 = /*#__PURE__*/template(`<h1>Welcome`),
    _tmpl$2$4 = /*#__PURE__*/template(`<div><b>Tester`),
    _tmpl$3$3 = /*#__PURE__*/template(`<div>My example text`);
  var welcome = () => {
    return [_tmpl$$6(), _tmpl$2$4(), _tmpl$3$3()];
  };

  var _tmpl$$5 = /*#__PURE__*/template(`<div style-marginbottom=1rem> is running on port <!> inside `),
    _tmpl$2$3 = /*#__PURE__*/template(`<span>server: v<!> . client: v`),
    _tmpl$3$2 = /*#__PURE__*/template(`<div id=neutralinoapp><h1>NeutralinoJs</h1><div id=info></div><br><img src=/icons/logo.gif alt=Neutralinojs><div><a href=#>Docs</a> &middot; <a href=#>Video tutorial`);
  /*
      Function to display information about the Neutralino app.
      This function updates the content of the 'info' element in the HTML
      with details regarding the running Neutralino application, including
      its ID, port, operating system, and version information.
  */
  function showInfo() {
    return [(() => {
      var _el$ = _tmpl$$5(),
        _el$2 = _el$.firstChild,
        _el$4 = _el$2.nextSibling;
        _el$4.nextSibling;
      insert(_el$, () => window.NL_APPID, _el$2);
      insert(_el$, () => window.NL_PORT, _el$4);
      insert(_el$, () => window.NL_OS, null);
      return _el$;
    })(), (() => {
      var _el$5 = _tmpl$2$3(),
        _el$6 = _el$5.firstChild,
        _el$8 = _el$6.nextSibling;
        _el$8.nextSibling;
      insert(_el$5, () => window.NL_VERSION, _el$8);
      insert(_el$5, () => window.NL_CVERSION, null);
      return _el$5;
    })()];
  }
  /*
      Function to open the official Neutralino documentation in the default web browser.
  */
  function openDocs() {
    Neutralino.os.open("https://neutralino.js.org/docs");
  }
  /*
      Function to open a tutorial video on Neutralino's official YouTube channel in the default web browser.
  */
  function openTutorial() {
    Neutralino.os.open("https://www.youtube.com/c/CodeZri");
  }
  var info = () => {
    return (() => {
      var _el$9 = _tmpl$3$2(),
        _el$0 = _el$9.firstChild,
        _el$1 = _el$0.nextSibling,
        _el$10 = _el$1.nextSibling,
        _el$11 = _el$10.nextSibling,
        _el$12 = _el$11.nextSibling,
        _el$13 = _el$12.firstChild,
        _el$14 = _el$13.nextSibling,
        _el$15 = _el$14.nextSibling;
      insert(_el$1, showInfo);
      _el$13.$$click = openDocs;
      _el$15.$$click = openTutorial;
      return _el$9;
    })();
  };
  delegateEvents(["click"]);

  function time() {
    return new Date().valueOf().toString();
  }
  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  const eventMap = new Map();
  function creatEvent(callback) {
    const id = time();
    eventMap.set(id, callback);
    return id;
  }
  function runEvent(id, data) {
    const func = eventMap.get(id);
    if (func) func(data);
    eventMap.delete(id);
  }

  const cacheFileMap = new Map();
  function loadCacheValue(map, key, wait = 1, attempts = 1000) {
    return new Promise(async resolve => {
      for (let i = 0; i < attempts; i++) {
        let value = map.get(key);
        if (value != undefined) {
          console.log(`load from cache ${key}`);
          resolve(value);
          return;
        }
        await sleep(wait);
      }
      resolve(null);
    });
  }
  async function ReadFile(file, callback, cache = true) {
    if (cache && cacheFileMap.has(file)) {
      callback(await loadCacheValue(cacheFileMap, file));
    } else {
      cacheFileMap.set(file, undefined);
      const type = file.split('.').pop();
      console.log(`readfile ${file}`);
      Neutralino.events.dispatch("readfile", {
        file: file,
        eventname: type,
        id: creatEvent(callback)
      });
    }
  }
  function ReaDirectory(path, callback) {
    console.log(`readdir ${path}`);
    Neutralino.events.dispatch("readdir", {
      path: path,
      eventname: "dir",
      id: creatEvent(callback)
    });
  }
  function WriteFile(file, data) {
    console.log(`writefile ${file}`);
    cacheFileMap.delete(file);
    Neutralino.events.dispatch("writefile", {
      file: file,
      data: JSON.stringify(data)
    });
  }
  function ReadDataFile(name, callback, cache = true) {
    ReadFile(`${"./data"}/${name}.json`, callback, cache);
  }
  async function ReadTemplateAndDataFile(templateFile, dataFile, options = {
    timeout: 10000,
    cache: true
  }) {
    return new Promise((resolve, reject) => {
      setTimeout(() => reject(null), options.timeout);
      ReadDataFile(templateFile, template => {
        ReadDataFile(dataFile, data => {
          resolve({
            template: template,
            data: data
          });
        }, options.cache);
      });
    });
  }
  function WriteDataFile(name, data) {
    WriteFile(`${"./data"}/${name}.json`, data);
  }
  Neutralino.events.on('json', event => {
    const {
      id,
      file,
      data
    } = event.detail;
    var jobj = JSON.parse(data);
    cacheFileMap.set(file, jobj);
    runEvent(id, jobj);
  });
  Neutralino.events.on('dir', event => {
    const {
      id,
      path,
      data
    } = event.detail;
    runEvent(id, data);
  });

  function queryNode(query) {
    return document.querySelectorAll(query);
  }

  var _tmpl$$4 = /*#__PURE__*/template(`<p>Loading...`),
    _tmpl$2$2 = /*#__PURE__*/template(`<p>Error: `);
  function getData(dataFile, loader) {
    const rr = createResource(createSignal(dataFile)[0], async file => await loader(file));
    return {
      rr: rr,
      refetch: rr[1].refetch
    };
  }
  function showData(getter, callback) {
    const [get] = getter.rr;
    return createComponent(Show, {
      get when() {
        return get.loading;
      },
      get fallback() {
        return createComponent(Show, {
          get when() {
            return get.error;
          },
          get fallback() {
            return callback(get());
          },
          get children() {
            var _el$2 = _tmpl$2$2();
              _el$2.firstChild;
            insert(_el$2, () => get.error, null);
            return _el$2;
          }
        });
      },
      get children() {
        return _tmpl$$4();
      }
    });
  }

  var _tmpl$$3 = /*#__PURE__*/template(`<div class=dialog-container><dialog><div class=title></div><div class=description></div><div class=buttonbar><button></button><button>`);
  function remove(e) {
    const node = e?.target?.parentNode?.parentNode?.parentNode;
    node.parentNode?.removeChild(node);
    document.getElementById("main")?.classList.remove("blur");
  }
  function submit(callback = () => {}) {
    return e => {
      remove(e);
      callback();
    };
  }
  const defaultInfo = () => ({});
  const [dialogInfo, setDialogInfo] = createSignal(defaultInfo());
  const resetDialog = () => setDialogInfo(defaultInfo());
  var dialog = () => {
    return dialogInfo().msg && (() => {
      var _el$ = _tmpl$$3(),
        _el$2 = _el$.firstChild,
        _el$3 = _el$2.firstChild,
        _el$4 = _el$3.nextSibling,
        _el$5 = _el$4.nextSibling,
        _el$6 = _el$5.firstChild,
        _el$7 = _el$6.nextSibling;
      insert(_el$3, () => dialogInfo().title || "Confirm");
      insert(_el$4, () => dialogInfo().msg);
      addEventListener(_el$6, "click", submit(dialogInfo().callback));
      insert(_el$6, () => dialogInfo().submit || "OK");
      _el$7.$$click = resetDialog;
      insert(_el$7, () => dialogInfo().cancel || "Cancel");
      createRenderEffect(_p$ => {
        var _v$ = !!(dialogInfo().submitHighlight ? true : false),
          _v$2 = !!(dialogInfo().cancelHighlight ? true : false);
        _v$ !== _p$.e && _el$6.classList.toggle("highlight", _p$.e = _v$);
        _v$2 !== _p$.t && _el$7.classList.toggle("highlight", _p$.t = _v$2);
        return _p$;
      }, {
        e: undefined,
        t: undefined
      });
      return _el$;
    })();
  };
  delegateEvents(["click"]);

  var _tmpl$$2 = /*#__PURE__*/template(`<label>`),
    _tmpl$2$1 = /*#__PURE__*/template(`<input data-type=input>`),
    _tmpl$3$1 = /*#__PURE__*/template(`<textarea data-type=textarea>`),
    _tmpl$4$1 = /*#__PURE__*/template(`<select data-type=select>`),
    _tmpl$5$1 = /*#__PURE__*/template(`<input data-type=checkbox type=checkbox>`),
    _tmpl$6$1 = /*#__PURE__*/template(`<div class=group>`),
    _tmpl$7$1 = /*#__PURE__*/template(`<div><a class="icon-undo space"></a><a class=icon-add></a><div class=grid3>`),
    _tmpl$8$1 = /*#__PURE__*/template(`<div><div class=table><div class="row head"><div class="cell center"><a class="icon-undo space"></a><a class=icon-add>`),
    _tmpl$9 = /*#__PURE__*/template(`<div>`),
    _tmpl$0 = /*#__PURE__*/template(`<option data-type=option>`),
    _tmpl$1 = /*#__PURE__*/template(`<div class=group><input type=checkbox><label>`),
    _tmpl$10 = /*#__PURE__*/template(`<div class=group><input type=radio><label>`),
    _tmpl$11 = /*#__PURE__*/template(`<div class=nowrap><a class="icon-move space"></a><a class="icon-edit space">`),
    _tmpl$12 = /*#__PURE__*/template(`<div><a class="icon-delete space">`),
    _tmpl$13 = /*#__PURE__*/template(`<span class=space>`),
    _tmpl$14 = /*#__PURE__*/template(`<div class=cell>`),
    _tmpl$15 = /*#__PURE__*/template(`<div class=row><div class="cell nowrap"><a class=icon-move></a><a class=icon-edit></a><a class=icon-delete>`),
    _tmpl$16 = /*#__PURE__*/template(`<div data-type=form>`);
  async function loadFile(file) {
    return new Promise((resolve, reject) => {
      setTimeout(() => reject(null), 10000);
      ReadFile(`${"./data"}/blueprint/${file}`, data => {
        resolve(data);
      });
    });
  }
  function createField(template, name, selected) {
    const hasFile = template.file !== undefined;
    if (template.file) {
      const getter = getData(template.file, loadFile);
      showData(getter, data => setOptions(data ? Object.entries(data) : []));
    }
    const [list, setList] = createSignal(Object.values(selected || {}));
    const [options, setOptions] = createSignal(["", ""]);
    const addEntry = () => {
      var newLine = {};
      for (const [key, value] of options()) {
        newLine[`${key}`] = ["string", "number", "boolean"].includes(typeof value) ? value : value.value;
      }
      setList([newLine, ...list()]);
    };
    const deleteEntry = index => {
      setDialogInfo({
        msg: "Do you really want to remove this entry?",
        submit: "Yes",
        cancel: "No",
        cancelHighlight: true,
        callback: () => {
          console.log();
          const oldlist = Object.values(list() || {});
          var newlist = [];
          for (let i = 0; i < oldlist.length; i++) {
            if (i !== index) newlist.push(oldlist[i]);
          }
          setList(newlist);
        }
      });
    };
    const whiteList = `${selected}`.split(",") ?? [];
    const type = template.type || 'input';
    const placeholder = `Type in ${name}`;
    const fieldValue = selected || template.value;
    return (() => {
      var _el$ = _tmpl$9();
      insert(_el$, createComponent(Show, {
        get when() {
          return memo(() => template.label === undefined)() ? true : template.label;
        },
        get children() {
          var _el$2 = _tmpl$$2();
          insert(_el$2, name);
          return _el$2;
        }
      }), null);
      insert(_el$, createComponent(Switch, {
        get children() {
          return [createComponent(Match, {
            when: type == "input",
            get children() {
              var _el$3 = _tmpl$2$1();
              setAttribute(_el$3, "data-field", name);
              setAttribute(_el$3, "name", name);
              setAttribute(_el$3, "placeholder", placeholder);
              _el$3.value = fieldValue || "";
              return _el$3;
            }
          }), createComponent(Match, {
            when: type == "textarea",
            get children() {
              var _el$4 = _tmpl$3$1();
              setAttribute(_el$4, "data-field", name);
              setAttribute(_el$4, "placeholder", placeholder);
              setAttribute(_el$4, "name", name);
              insert(_el$4, fieldValue || "");
              return _el$4;
            }
          }), createComponent(Match, {
            when: type == "select",
            get children() {
              var _el$5 = _tmpl$4$1();
              setAttribute(_el$5, "data-field", name);
              setAttribute(_el$5, "name", name);
              insert(_el$5, createComponent(For, {
                get each() {
                  return options();
                },
                children: ([key, value]) => (() => {
                  var _el$17 = _tmpl$0();
                  _el$17.value = `${value}`;
                  _el$17.selected = fieldValue == value;
                  insert(_el$17, key);
                  return _el$17;
                })()
              }));
              return _el$5;
            }
          }), createComponent(Match, {
            when: type == "checkbox" && !hasFile,
            get children() {
              var _el$6 = _tmpl$5$1();
              setAttribute(_el$6, "data-field", name);
              setAttribute(_el$6, "name", name);
              _el$6.value = fieldValue || false;
              return _el$6;
            }
          }), createComponent(Match, {
            when: type == "checkbox" && hasFile,
            get children() {
              var _el$7 = _tmpl$6$1();
              setAttribute(_el$7, "data-field", name);
              setAttribute(_el$7, "data-value", fieldValue);
              insert(_el$7, createComponent(For, {
                get each() {
                  return options();
                },
                children: ([key, value]) => (() => {
                  var _el$18 = _tmpl$1(),
                    _el$19 = _el$18.firstChild,
                    _el$20 = _el$19.nextSibling;
                  setAttribute(_el$19, "name", key);
                  insert(_el$20, key);
                  createRenderEffect(() => _el$19.checked = whiteList.includes(`${value}`));
                  return _el$18;
                })()
              }));
              return _el$7;
            }
          }), createComponent(Match, {
            when: type == "radio",
            get children() {
              var _el$8 = _tmpl$6$1();
              setAttribute(_el$8, "data-field", name);
              setAttribute(_el$8, "data-value", fieldValue);
              insert(_el$8, createComponent(For, {
                get each() {
                  return options();
                },
                children: ([key, value]) => (() => {
                  var _el$21 = _tmpl$10(),
                    _el$22 = _el$21.firstChild,
                    _el$23 = _el$22.nextSibling;
                  setAttribute(_el$22, "name", name);
                  _el$22.checked = fieldValue == value;
                  insert(_el$23, key);
                  return _el$21;
                })()
              }));
              return _el$8;
            }
          }), createComponent(Match, {
            when: type == "list",
            get children() {
              var _el$9 = _tmpl$7$1(),
                _el$0 = _el$9.firstChild,
                _el$1 = _el$0.nextSibling,
                _el$10 = _el$1.nextSibling;
              setAttribute(_el$9, "data-field", name);
              _el$1.$$click = addEntry;
              setAttribute(_el$10, "data-field", `${name}_list`);
              insert(_el$10, createComponent(For, {
                get each() {
                  return list();
                },
                children: (value, index) => [_tmpl$11(), (() => {
                  var _el$25 = _tmpl$9();
                  insert(_el$25, createComponent(For, {
                    get each() {
                      return options();
                    },
                    children: ([key]) => (() => {
                      var _el$28 = _tmpl$13();
                      insert(_el$28, () => value[key]);
                      return _el$28;
                    })()
                  }));
                  return _el$25;
                })(), (() => {
                  var _el$26 = _tmpl$12(),
                    _el$27 = _el$26.firstChild;
                  _el$27.$$click = () => deleteEntry(index());
                  return _el$26;
                })()]
              }));
              return _el$9;
            }
          }), createComponent(Match, {
            when: type == "table",
            get children() {
              var _el$11 = _tmpl$8$1(),
                _el$12 = _el$11.firstChild,
                _el$13 = _el$12.firstChild,
                _el$14 = _el$13.firstChild,
                _el$15 = _el$14.firstChild,
                _el$16 = _el$15.nextSibling;
              setAttribute(_el$11, "data-field", name);
              setAttribute(_el$12, "data-field", `${name}_table`);
              setAttribute(_el$13, "data-field", `${name}_table_rowhead`);
              _el$16.$$click = addEntry;
              insert(_el$13, createComponent(For, {
                get each() {
                  return options();
                },
                children: ([key, value]) => (() => {
                  var _el$29 = _tmpl$14();
                  insert(_el$29, key);
                  return _el$29;
                })()
              }), null);
              insert(_el$12, createComponent(For, {
                get each() {
                  return list();
                },
                children: (value, index) => (() => {
                  var _el$30 = _tmpl$15(),
                    _el$31 = _el$30.firstChild,
                    _el$32 = _el$31.firstChild,
                    _el$33 = _el$32.nextSibling,
                    _el$34 = _el$33.nextSibling;
                  _el$34.$$click = () => deleteEntry(index());
                  insert(_el$30, createComponent(For, {
                    get each() {
                      return options();
                    },
                    children: ([key, tpl]) => {
                      if (tpl.label === undefined) tpl.label = false;
                      return (() => {
                        var _el$35 = _tmpl$14();
                        insert(_el$35, () => createField(tpl, key, value[key]));
                        return _el$35;
                      })();
                    }
                  }), null);
                  return _el$30;
                })()
              }), null);
              return _el$11;
            }
          })];
        }
      }), null);
      createRenderEffect(() => className(_el$, template.class || ""));
      return _el$;
    })();
  }
  function getFormData() {
    var node = queryNode(`[data-type="form"]`).item(0);
    if (node) {
      var prev_data = node.getAttribute("data");
      if (!prev_data || Object.keys(prev_data).length == 0) return;
      var inputs = node.querySelectorAll('[data-type="input"]');
      var data = Object.assign({}, JSON.parse(prev_data));
      for (const input of inputs) {
        var key = input.getAttribute("name");
        var value = input.value;
        if (key) data[key] = value;else console.log(JSON.stringify(input));
      }
      return data;
    }
    return null;
  }
  function createFields(templates, data) {
    const map = {};
    for (const key of Object.keys(templates)) {
      let groupKeys = templates[key]?.parent;
      let currentMap = map;
      if (key !== 'root') {
        groupKeys = groupKeys ? `root.${groupKeys}` : 'root';
        for (const groupKey of groupKeys.split('.')) {
          if (!currentMap[groupKey]) currentMap[groupKey] = {};
          currentMap = currentMap[groupKey];
        }
      }
      currentMap[key] = {};
    }
    return createElement('root', map, templates, data);
  }
  function createElement(key, map, templates, data) {
    const template = templates[key] || {};
    const element = document.createElement(template.domType || 'div');
    setAttribute(element, "data-key", key);
    if (template.id) setAttribute(element, "id", template.id);
    const classList = template?.class?.split(" ") || [];
    classList.forEach(clazz => element.classList.add(clazz));
    for (const [key, field] of Object.entries(map || {})) {
      let node = null;
      const tpl = templates[key] || {};
      if (!tpl || !tpl.type) node = createElement(key, field, templates, data);else node = createField(tpl, key, data[key]);
      element.appendChild(node);
    }
    return element;
  }
  var form = loaded => {
    return (() => {
      var _el$36 = _tmpl$16();
      insert(_el$36, () => createFields(loaded.template, loaded.data));
      createRenderEffect(() => setAttribute(_el$36, "data-json", JSON.stringify(loaded.data)));
      return _el$36;
    })();
  };
  delegateEvents(["click"]);

  var _tmpl$$1 = /*#__PURE__*/template(`<input id=tab_file type=radio name=tab>`),
    _tmpl$2 = /*#__PURE__*/template(`<label for=tab_file>`),
    _tmpl$3 = /*#__PURE__*/template(`<div class=tab>`),
    _tmpl$4 = /*#__PURE__*/template(`<div class=tabs><input id=tab_overview type=radio name=tab checked><label for=tab_overview></label><div class=tab><div class=table><div class="row head"><div class=cell>Name</div><div class=cell>Path`),
    _tmpl$5 = /*#__PURE__*/template(`<div class="row link"><div class="cell capitalize"></div><div class=cell>`),
    _tmpl$6 = /*#__PURE__*/template(`<h1 class=grid2><div></div><div class=right><a class="icon-save space"></a><a class=icon-load>`),
    _tmpl$7 = /*#__PURE__*/template(`<div id=file>`),
    _tmpl$8 = /*#__PURE__*/template(`<div class=buttonbar><button><i class="icon-save space"></i>Save</button><button><i class="icon-cancel space"></i>Cancel`);
  const [fileList, setFileList] = createSignal([]);
  const [file, setFile] = createSignal(undefined);
  const [list, setList] = createSignal([]);
  function writeFile(file) {
    var data = getFormData();
    if (data) {
      WriteDataFile(file, data);
    }
  }
  function updater(dir, name) {
    return {
      get: () => getData(name, file => ReadTemplateAndDataFile(`blueprint/${dir.replace(/s$/, '')}`, `${dir}/${name}`)),
      save: () => writeFile(`${dir}/${name}`)
    };
  }
  var files = dir => {
    ReaDirectory(`${"./data"}/${dir}`, setFileList);
    return (() => {
      var _el$ = _tmpl$4(),
        _el$2 = _el$.firstChild,
        _el$3 = _el$2.nextSibling,
        _el$4 = _el$3.nextSibling,
        _el$5 = _el$4.firstChild;
        _el$5.firstChild;
      insert(_el$3, dir);
      insert(_el$5, createComponent(For, {
        get each() {
          return fileList();
        },
        children: file => {
          const name = file.entry.split('.')[0];
          return (() => {
            var _el$0 = _tmpl$5(),
              _el$1 = _el$0.firstChild,
              _el$10 = _el$1.nextSibling;
            _el$0.$$click = () => {
              setFile(name);
              document.getElementById("tab_file")?.click();
            };
            insert(_el$1, name);
            insert(_el$10, () => file.path);
            return _el$0;
          })();
        }
      }), null);
      insert(_el$, createComponent(Show, {
        get when() {
          return file();
        },
        get children() {
          return [_tmpl$$1(), (() => {
            var _el$8 = _tmpl$2();
            insert(_el$8, () => dir.replace(/s$/, ''));
            return _el$8;
          })(), (() => {
            var _el$9 = _tmpl$3();
            insert(_el$9, () => {
              const u = updater(dir, file() || "");
              const g = u.get();
              return [(() => {
                var _el$11 = _tmpl$6(),
                  _el$12 = _el$11.firstChild,
                  _el$13 = _el$12.nextSibling,
                  _el$14 = _el$13.firstChild,
                  _el$15 = _el$14.nextSibling;
                insert(_el$12, file);
                addEventListener(_el$14, "click", u.save);
                addEventListener(_el$15, "click", g.refetch);
                return _el$11;
              })(), (() => {
                var _el$16 = _tmpl$7();
                insert(_el$16, () => showData(g, loaded => form(loaded)));
                return _el$16;
              })(), (() => {
                var _el$17 = _tmpl$8(),
                  _el$18 = _el$17.firstChild,
                  _el$19 = _el$18.nextSibling;
                addEventListener(_el$18, "click", u.save);
                _el$19.$$click = () => {
                  setFile();
                  document.getElementById("tab_overview")?.click();
                };
                return _el$17;
              })()];
            });
            return _el$9;
          })()];
        }
      }), null);
      return _el$;
    })();
  };
  delegateEvents(["click"]);

  var _tmpl$ = /*#__PURE__*/template(`<div id=body><div id=main><div id=menu class=panel><button>Tester</button><button>Testcases</button><button>Info</button></div><div id=content class=panel><div class=page>`);
  var index = () => {
    const [page, setPage] = createSignal(0);
    return [memo(dialog), (() => {
      var _el$ = _tmpl$(),
        _el$2 = _el$.firstChild,
        _el$3 = _el$2.firstChild,
        _el$4 = _el$3.firstChild,
        _el$5 = _el$4.nextSibling,
        _el$6 = _el$5.nextSibling,
        _el$7 = _el$3.nextSibling,
        _el$8 = _el$7.firstChild;
      _el$4.$$click = () => setPage(0);
      _el$5.$$click = () => setPage(1);
      _el$6.$$click = () => setPage(2);
      insert(_el$8, createComponent(Switch, {
        get children() {
          return [createComponent(Match, {
            get when() {
              return page() == 0;
            },
            get children() {
              return welcome();
            }
          }), createComponent(Match, {
            get when() {
              return page() == 1;
            },
            get children() {
              return files("testcases");
            }
          }), createComponent(Match, {
            get when() {
              return page() == 2;
            },
            get children() {
              return info();
            }
          })];
        }
      }));
      createRenderEffect(() => _el$2.classList.toggle("blur", !!(dialogInfo().msg ? true : false)));
      return _el$;
    })()];
  };
  delegateEvents(["click"]);

  //import style_default from "./styles/default.css.js" with { type: 'css' };
  //import styles_remix from 'remixicon/fonts/remixicon.css' with { type: 'css' };
  //import styles from "./styles/styles.css.js" with { type: 'css' };
  //document.adoptedStyleSheets.push(style_default);
  //document.adoptedStyleSheets.push(styles);
  //document.adoptedStyleSheets.push(styles_remix);
  /*
      Function to set up a system tray menu with options specific to the window mode.
      This function checks if the application is running in window mode, and if so,
      it defines the tray menu items and sets up the tray accordingly.
  */
  function setTray() {
    // Tray menu is only available in window mode
    if (window.NL_MODE != "window") {
      console.log("INFO: Tray menu is only available in the window mode.");
      return;
    }
    // Define tray menu items
    let tray = {
      icon: "/resources/icons/trayIcon.png",
      menuItems: [{
        id: "VERSION",
        text: "Get version"
      }, {
        id: "SEP",
        text: "-"
      }, {
        id: "QUIT",
        text: "Quit"
      }]
    };
    // Set the tray menu
    Neutralino.os.setTray(tray);
  }
  /*
      Function to handle click events on the tray menu items.
      This function performs different actions based on the clicked item's ID,
      such as displaying version information or exiting the application.
  */
  function onTrayMenuItemClicked(event) {
    switch (event.detail.id) {
      case "VERSION":
        // Display version information
        Neutralino.os.showMessageBox("Version information", `Neutralinojs server: v${window.NL_VERSION} | Neutralinojs client: v${window.NL_CVERSION}`);
        break;
      case "QUIT":
        // Exit the application
        Neutralino.app.exit();
        break;
    }
  }
  /*
      Function to handle the window close event by gracefully exiting the Neutralino application.
  */
  function onWindowClose() {
    Neutralino.app.exit();
  }
  function getPath(path) {
    return path.startsWith('./') ? path.replace('.', window.NL_DATAPATH) : path;
  }
  async function onWriteFile(event) {
    const {
      file,
      data
    } = event.detail;
    try {
      await Neutralino.filesystem.writeFile(getPath(file), data);
    } catch (error) {
      console.error('Write file failed:', JSON.stringify(error));
    }
  }
  async function onReadFile(event) {
    const {
      file,
      eventname,
      id
    } = event.detail;
    try {
      var data = await Neutralino.filesystem.readFile(getPath(file));
      await Neutralino.events.dispatch(eventname, {
        id: id,
        file: file,
        data: data
      });
    } catch (error) {
      console.error('Read file failed:', JSON.stringify(error));
    }
  }
  async function onReadDir(event) {
    const {
      path,
      eventname,
      id
    } = event.detail;
    try {
      var data = await Neutralino.filesystem.readDirectory(getPath(path));
      await Neutralino.events.dispatch(eventname, {
        id: id,
        path: path,
        data: data
      });
    } catch (error) {
      console.error('Read dir failed:', JSON.stringify(error));
    }
  }
  function onReady() {
    render(index, document.body);
  }
  // Initialize Neutralino
  Neutralino.init();
  // Register event listeners
  Neutralino.events.on("trayMenuItemClicked", onTrayMenuItemClicked);
  Neutralino.events.on("windowClose", onWindowClose);
  Neutralino.events.on("writefile", onWriteFile);
  Neutralino.events.on("readfile", onReadFile);
  Neutralino.events.on("readdir", onReadDir);
  // Conditional initialization: Set up system tray if not running on macOS
  if (window.NL_OS != "Darwin") {
    // TODO: Fix https://github.com/neutralinojs/neutralinojs/issues/615
    setTray();
  }
  Neutralino.events.on("ready", onReady);

})();
