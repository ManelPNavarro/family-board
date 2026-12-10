import React, { useEffect, useRef, useState } from 'react';
import { Check, Leaf, Pencil, Plus, Trash2, X } from 'lucide-react';
import { grocerySuggestions, searchKey } from '../shared/grocery-suggestions.js';
import { groceryProduceDefault } from '../shared/grocery-produce.js';
import { api } from './api.js';
import { watchRefresh } from './refresh.js';

const path = '/api/groceries';
const messages = {
  loading: 'S’està carregant la llista…',
  session: 'Actualitza la pàgina per renovar la sessió.',
  unavailable: 'No s’ha pogut carregar la llista.',
  save: 'No s’ha pogut desar el canvi. Torna-ho a provar.',
};

export function GroceryList() {
  const [items, setItems] = useState(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [draftProduce, setDraftProduce] = useState(null);
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const refreshRequest = useRef(null);
  const pending = useRef(false);
  const creation = useRef(null);
  const addDialog = useRef(null);
  const addButton = useRef(null);
  const addInput = useRef(null);
  const firstSuggestion = useRef(null);
  const historyRequest = useRef(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!adding || !viewport) return;

    const dialog = addDialog.current;
    const updateViewport = () => {
      dialog.style.setProperty('--add-viewport-height', `${viewport.height}px`);
      dialog.style.setProperty('--add-viewport-top', `${viewport.offsetTop}px`);
    };

    updateViewport();
    viewport.addEventListener('resize', updateViewport);
    viewport.addEventListener('scroll', updateViewport);
    return () => {
      viewport.removeEventListener('resize', updateViewport);
      viewport.removeEventListener('scroll', updateViewport);
      dialog.style.removeProperty('--add-viewport-height');
      dialog.style.removeProperty('--add-viewport-top');
    };
  }, [adding]);

  async function loadHistory() {
    historyRequest.current?.abort();
    const controller = new AbortController();
    historyRequest.current = controller;
    try {
      const { products } = await api(`${path}/history`, { signal: controller.signal });
      if (!controller.signal.aborted) setHistory(products ?? []);
    } catch {
      // A failed history request should not interrupt adding an item.
    }
  }

  function openAddDialog() {
    if (message === 'save') setMessage('');
    setAdding(true);
    addDialog.current.showModal();
    addInput.current.focus();
  }

  function onDialogClose() {
    setAdding(false);
    setSuggestionsOpen(false);
    historyRequest.current?.abort();
    addButton.current?.focus();
  }

  function selectSuggestion(title) {
    setDraft(title);
    setDraftProduce(null);
    addInput.current?.focus();
    setSuggestionsOpen(false);
  }

  async function refresh() {
    if (pending.current || (refreshRequest.current && !refreshRequest.current.signal.aborted)) return;
    const controller = new AbortController();
    refreshRequest.current = controller;
    try {
      const { items } = await api(path, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setItems(items);
        setMessage((current) => current === 'save' ? current : '');
      }
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error.message === 'session' ? 'session' : 'unavailable');
    } finally {
      if (refreshRequest.current === controller) refreshRequest.current = null;
    }
  }

  useEffect(() => {
    const stop = watchRefresh(refresh, 15_000);
    return () => {
      refreshRequest.current?.abort();
      historyRequest.current?.abort();
      stop();
    };
  }, []);

  async function write(method, id, data, optimisticItem) {
    if (pending.current) return false;
    pending.current = true;
    refreshRequest.current?.abort();
    setBusy(true);
    setMessage('');
    if (optimisticItem) {
      setItems((previous) => previous.map((entry) => entry.id === id ? { ...entry, ...data } : entry));
    }
    try {
      const result = await api(id ? `${path}/${id}` : path, {
        method,
        ...(data && {
          body: JSON.stringify(data),
          headers: { 'Content-Type': 'application/json' },
        }),
      });
      setItems((previous) => {
        if (method === 'DELETE') return previous.filter((entry) => entry.id !== id);
        const { item } = result;
        return previous.some((entry) => entry.id === item.id)
          ? previous.map((entry) => entry.id === item.id ? item : entry)
          : [...previous, item];
      });
      return true;
    } catch (error) {
      if (optimisticItem) {
        setItems((previous) => previous.map((entry) => entry.id === id ? optimisticItem : entry));
      }
      setMessage(error.message === 'session' ? 'session' : 'save');
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
      void refresh();
    }
  }

  async function add(event) {
    event.preventDefault();
    const typedTitle = draft.trim();
    if (!typedTitle || pending.current) return;
    const key = searchKey(typedTitle);
    const existingItem = [...active, ...checked].find((item) => searchKey(item.title) === key);
    const title = existingItem?.title ?? typedTitle;
    if (creation.current?.title !== title) {
      creation.current = { id: crypto.randomUUID(), title };
    }

    const classification = draftProduce === null
      ? { suggestedProduce: defaultProduce }
      : { produce: draftProduce };
    if (await write('POST', null, { ...creation.current, ...classification })) {
      creation.current = null;
      setDraft('');
      setDraftProduce(null);
      addDialog.current?.close();
    }
  }

  async function rename(event) {
    event.preventDefault();
    const title = editing.title.trim();
    const changes = {};
    if (title !== editing.originalTitle) changes.title = title;
    if (changes.title || editing.produce !== editing.originalProduce) changes.produce = editing.produce;
    if (!Object.keys(changes).length || (title && await write('PATCH', editing.id, changes))) {
      setEditing(null);
    }
  }

  const enabled = items !== null && message !== 'session';
  const active = items?.filter((item) => !item.checked) ?? [];
  const checked = items?.filter((item) => item.checked) ?? [];
  const defaultProduce = groceryProduceDefault(draft, history);
  const suggestions = suggestionsOpen && enabled && !busy
    ? grocerySuggestions(draft, history.map(({ title }) => title), active)
    : [];

  function renderItem(item) {
    return (
      <li className={`grocery-item${item.checked ? ' grocery-item-checked' : ''}${item.produce ? ' grocery-item-produce' : ''}`} key={item.id}>
        {editing?.id === item.id ? (
          <form className="grocery-edit" onSubmit={rename}>
            <div className="grocery-edit-fields">
              <input className="grocery-name" aria-label="Nom del producte" maxLength={120} value={editing.title} autoFocus
                readOnly={busy} onChange={(event) => setEditing({ ...editing, title: event.target.value })} />
              <label className="grocery-produce-toggle">
                <input type="checkbox" checked={editing.produce} disabled={busy}
                  onChange={(event) => setEditing({ ...editing, produce: event.target.checked })} />
                Fruita o verdura
              </label>
            </div>
            <button type="submit" disabled={!editing.title.trim() || busy} aria-label="Desa el nom"><Check /></button>
            <button type="button" disabled={busy} onClick={() => setEditing(null)} aria-label="Cancel·la l’edició"><X /></button>
          </form>
        ) : (
          <>
            <label className="grocery-check">
              <input type="checkbox" checked={item.checked} disabled={busy || !enabled}
                onChange={(event) => void write('PATCH', item.id, { checked: event.target.checked }, item)} />
              <span>{item.title}</span>
            </label>
            <div className="grocery-actions">
              <button type="button" disabled={busy || !enabled} aria-label={`Edita ${item.title}`}
                onClick={() => setEditing({ ...item, produce: Boolean(item.produce), originalTitle: item.title, originalProduce: Boolean(item.produce) })}><Pencil size={16} aria-hidden="true" /></button>
              <button type="button" disabled={busy || !enabled} aria-label={`Elimina ${item.title}`}
                onClick={() => void write('DELETE', item.id)}><Trash2 size={16} aria-hidden="true" /></button>
            </div>
          </>
        )}
      </li>
    );
  }

  return (
    <section className="groceries" aria-labelledby="groceries">
      <header className="dashboard-heading grocery-heading">
        <h1 id="groceries">Llista de la compra</h1>
        <button
          type="button"
          className="grocery-add-trigger"
          ref={addButton}
          aria-label="Afegeix un producte"
          aria-haspopup="dialog"
          disabled={!enabled || busy}
          onClick={openAddDialog}
        >
          <Plus size={23} aria-hidden="true" />
          <span>Afegeix</span>
        </button>
      </header>
      <dialog
        ref={addDialog}
        className="grocery-dialog grocery-add-dialog"
        aria-labelledby="grocery-dialog-title"
        onClose={onDialogClose}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setSuggestionsOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && suggestions.length) {
            event.preventDefault();
            addInput.current?.focus();
            setSuggestionsOpen(false);
          }
        }}
      >
        <header className="grocery-dialog-header">
          <h2 id="grocery-dialog-title">Afegeix un producte</h2>
          <button type="button" aria-label="Tanca" onClick={() => addDialog.current.close()}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <form className="grocery-add" onSubmit={add}>
          <input ref={addInput} type="text" aria-label="Producte nou" placeholder="Nom del producte"
            autoComplete="off" value={draft} maxLength={120} readOnly={busy || !enabled}
            onFocus={() => {
              setSuggestionsOpen(true);
              void loadHistory();
            }}
            onChange={(event) => {
              setDraft(event.target.value);
              if (!event.target.value.trim()) setDraftProduce(null);
              setSuggestionsOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' && suggestions.length) {
                event.preventDefault();
                firstSuggestion.current?.focus();
              }
            }} />
          <button type="submit" disabled={!enabled || busy || !draft.trim()}><Plus size={18} aria-hidden="true" /> Afegeix</button>
        </form>
        <label className="grocery-produce-toggle grocery-add-produce">
          <input type="checkbox" checked={draftProduce ?? defaultProduce} disabled={busy || !enabled}
            onChange={(event) => setDraftProduce(event.target.checked)} />
          Fruita o verdura
        </label>
        {suggestions.length > 0 && (
          <ul className="grocery-suggestions" aria-label="Productes suggerits">
            {suggestions.map((title, index) => (
              <li key={title}>
                <button type="button" ref={index === 0 ? firstSuggestion : null}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => selectSuggestion(title)}>{title}</button>
              </li>
            ))}
          </ul>
        )}
        {adding && message && <p className="agenda-message" role="status">{messages[message]}</p>}
      </dialog>
      <div className="card grocery-list-card">
        {!adding && message && <p className="agenda-message" role="status">{messages[message]}</p>}
        {items?.length === 0 && <p className="grocery-empty">La llista és buida.</p>}
        {items?.length > 0 && active.length === 0 && <p className="grocery-empty">Ja ho heu comprat tot.</p>}
        {[
          { id: 'produce', title: 'Fruita i verdura', entries: active.filter((item) => item.produce) },
          { id: 'other', title: 'Resta de la compra', entries: active.filter((item) => !item.produce) },
        ].filter(({ entries }) => entries.length).map(({ id, title, entries }) => (
          <section className={`grocery-group grocery-group-${id}`} key={id} aria-labelledby={`grocery-${id}`}>
            <h2 id={`grocery-${id}`}>
              {id === 'produce' && <Leaf size={18} aria-hidden="true" />}
              {title}
              <span>{entries.length}</span>
            </h2>
            <ul className="grocery-items" aria-labelledby={`grocery-${id}`}>{entries.map(renderItem)}</ul>
          </section>
        ))}
        {checked.length > 0 && (
          <section className="grocery-group grocery-checked" aria-labelledby="grocery-done">
            <h2 id="grocery-done">Comprats <span>{checked.length}</span></h2>
            <ul className="grocery-items" aria-labelledby="grocery-done">{checked.map(renderItem)}</ul>
          </section>
        )}
      </div>
    </section>
  );
}
