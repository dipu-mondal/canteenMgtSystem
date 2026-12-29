import { Fragment, useState } from 'react';
import { faBasketShopping, faLayerGroup, faPen, faScaleBalanced, faTags, faTrash } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import PillSwitch from '../components/PillSwitch';
import { Sheet } from '../components/StaffSheet';
import { Card, ErrorNote, Stat, StatBody, Table } from '../components/ui';
import { api } from '../lib/api';
import { BAZAR_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';
import './bazarManagement.css';

const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/** The entry written in last: the one with the highest id. */
const newest = (entries) => entries.reduce((last, entry) => (!last || entry.id > last.id ? entry : last), null);

/** The result message keys of each list's add, edit and remove. */
const OPS = {
  items: { add: 'bazarItemAdd', edit: 'bazarItemEdit', remove: 'bazarItemRemove' },
  units: { add: 'bazarUnitAdd', edit: 'bazarUnitEdit', remove: 'bazarUnitRemove' },
  categories: { add: 'bazarCategoryAdd', edit: 'bazarCategoryEdit', remove: 'bazarCategoryRemove' },
};

/** One name form's fields: the name, the item's category, and the marks on them. */
function useNameFields(initialCategory = '') {
  const [name, setName] = useState('');
  const [wrong, setWrong] = useState(false);
  const [category, setCategory] = useState(initialCategory);
  const [categoryWrong, setCategoryWrong] = useState(false);
  return {
    name, setName, wrong, setWrong, category, setCategory, categoryWrong, setCategoryWrong,
    onName: (event) => {
      setName(event.target.value);
      setWrong(false);
    },
    onCategory: (event) => {
      setCategory(event.target.value);
      setCategoryWrong(false);
    },
  };
}

/**
 * One of the canteen's three bazar lists (items, units or categories): what the server holds, and
 * two forms on it — the adder, for a new name, and the editor, for a new name (and an item's
 * category) on one entry. Each form checks its fields first (a blank name, a name already on the
 * list in any case, the entry's own aside, an item with no category) and marks the field instead
 * of printing a message. `onChange` runs after an add, an edit or a remove, for a list whose
 * changes show on another.
 */
function useBazarList(kind, action, onChange) {
  const { data, error, reload } = useApi(`/admin/bazar-${kind}`);
  const adder = useNameFields();
  const editor = useNameFields();
  const [editing, setEditing] = useState(null);
  const entries = data?.entries ?? [];
  const needsCategory = kind === 'items';

  /** A fresh start for the adder sheet: no name and no marks; the picked category stays. */
  const reset = () => {
    adder.setName('');
    adder.setWrong(false);
    adder.setCategoryWrong(false);
  };

  /** The editor opens on one entry, with its name and its category filled in. */
  const startEdit = (entry) => {
    editor.setName(entry.name);
    editor.setCategory(entry.category_id ? String(entry.category_id) : '');
    editor.setWrong(false);
    editor.setCategoryWrong(false);
    setEditing(entry);
  };
  const stopEdit = () => setEditing(null);

  /** Checks a form and sends it; true once the list holds it, so the sheet can close. */
  const send = async (fields, entry) => {
    const clean = fields.name.trim();
    const badName = !clean || entries.some((other) => other.id !== entry?.id && other.name.toLowerCase() === clean.toLowerCase());
    const badCategory = needsCategory && !fields.category;
    if (badName || badCategory) {
      fields.setWrong(badName);
      fields.setCategoryWrong(badCategory);
      return false;
    }
    const body = needsCategory ? { name: clean, bazar_category_id: Number(fields.category) } : { name: clean };
    const result = entry
      ? await action.run(OPS[kind].edit, () => api(`/admin/bazar-${kind}/${entry.id}`, { method: 'PUT', body }))
      : await action.run(OPS[kind].add, () => api(`/admin/bazar-${kind}`, { method: 'POST', body }));
    if (!result.ok) {
      // the server names the field it refused: that field takes the mark
      const errors = result.failure?.payload?.errors ?? {};
      fields.setWrong(Boolean(errors.name));
      fields.setCategoryWrong(Boolean(errors.bazar_category_id));
      return false;
    }
    await reload();
    onChange?.();
    return true;
  };

  // after an add the category stays picked: the next item is often of the same kind
  const add = async () => {
    const saved = await send(adder);
    if (saved) adder.setName('');
    return saved;
  };
  const save = async () => {
    const saved = await send(editor, editing);
    if (saved) setEditing(null);
    return saved;
  };

  const remove = async (entry) => {
    const result = await action.run(OPS[kind].remove, () => api(`/admin/bazar-${kind}/${entry.id}`, { method: 'DELETE' }));
    if (!result.ok) return;
    await reload();
    onChange?.();
  };

  return { kind, data, error, entries, reload, adder, editor, editing, reset, add, startEdit, stopEdit, save, remove };
}

/** A field's leading icon: it opens the field's hint sheet. */
function HintIcon({ hint, icon, onHint }) {
  const open = () => onHint(hint);
  return (
    <span
      className="field-icon"
      role="button"
      tabIndex={0}
      aria-label={`${BAZAR_HINTS[hint].title} help`}
      onClick={open}
      onKeyDown={activate(open)}
    >
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );
}

/**
 * A list's name form, in its sheet: the name, then its Save button. The item form also picks the
 * item's category from the category list. Each field's icon opens its hint sheet. `fields` are the
 * adder's or the editor's; `onSubmit` saves them and is true once the list holds them.
 */
function NameForm({ kind, fields, label, icon, button, busy, onHint, onSubmit, onSaved, categories }) {
  const submit = async (event) => {
    event.preventDefault();
    if (await onSubmit()) onSaved?.();
  };
  return (
    <form className="bazar-name-form" onSubmit={submit} noValidate>
      <div className="field">
        <div className="field-wrap">
          <HintIcon hint={kind} icon={icon} onHint={onHint} />
          <input
            type="text"
            aria-label={label}
            title={label}
            placeholder={label}
            maxLength={60}
            aria-invalid={fields.wrong}
            value={fields.name}
            onChange={fields.onName}
          />
        </div>
      </div>
      {categories && (
        <div className="field">
          <div className="field-wrap">
            <HintIcon hint="item_category" icon={faTags} onHint={onHint} />
            <select
              aria-label="Item category"
              title="Item category"
              aria-invalid={fields.categoryWrong}
              value={fields.category}
              onChange={fields.onCategory}
            >
              <option value="">Pick a category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
          </div>
        </div>
      )}
      <button type="submit" className="members-add" disabled={busy}>{button}</button>
    </form>
  );
}

/** A row's icon button: edit an entry, or remove one. */
function RowIcon({ label, icon, onPress, danger }) {
  return (
    <span
      className={danger ? 'row-icon row-icon-danger' : 'row-icon'}
      role="button"
      tabIndex={0}
      aria-label={label}
      title={label}
      onClick={onPress}
      onKeyDown={activate(onPress)}
    >
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );
}

/** A row of the table: its number, the name, and its edit and remove icons. */
function EntryRow({ list, entry, number }) {
  return (
    <tr>
      <td>{number}</td>
      <td>{entry.name}</td>
      <td className="row-actions">
        <RowIcon label={`Edit ${entry.name}`} icon={faPen} onPress={() => list.startEdit(entry)} />
        <RowIcon label={`Remove ${entry.name}`} icon={faTrash} onPress={() => list.remove(entry)} danger />
      </td>
    </tr>
  );
}

/**
 * The items under their categories: the categories by name, the items without one last under "No
 * category", and the items by name in each (as the server lists them).
 */
function byCategory(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.category ?? '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
    .map(([name, entries]) => ({ name: name || 'No category', entries }));
}

/**
 * The one table, the same three columns for every list: Sl, the name, and the edit and remove
 * icons on each row; the items grouped under their categories.
 */
function NameTable({ list, empty, grouped, tools, search }) {
  const head = ['Sl', 'Name', 'Action'];
  let number = 0;
  return (
    <Table head={head} className="table-scroll bazar-table" tools={tools} search={search}>
      {list.entries.length === 0 ? (
        <tr>
          <td className="table-empty" colSpan={head.length}>{empty}</td>
        </tr>
      ) : grouped ? (
        byCategory(list.entries).map((group) => (
          <Fragment key={group.name}>
            <tr className="bazar-group">
              <td colSpan={head.length}>{group.name}</td>
            </tr>
            {group.entries.map((entry) => {
              number += 1;
              return <EntryRow key={entry.id} list={list} entry={entry} number={number} />;
            })}
          </Fragment>
        ))
      ) : (
        list.entries.map((entry, index) => <EntryRow key={entry.id} list={list} entry={entry} number={index + 1} />)
      )}
    </Table>
  );
}

/**
 * The three lists: the card and button that open each adder, the sheets, the pill over the table,
 * and how the table reads it.
 */
const ADDERS = [
  { kind: 'items', title: 'Add a bazar item', subtitle: 'Its name and its category.', button: 'Add Item', label: 'Add item', field: 'Item name', save: 'Save item', icon: faBasketShopping, edit: 'Edit the bazar item', tab: 'Bazar items', note: 'By category.', search: 'Search items or categories', empty: 'No bazar items yet.' },
  { kind: 'categories', title: 'Add a category', subtitle: 'A group for bazar items.', button: 'Add Category', label: 'Add category', field: 'Category name', save: 'Save category', icon: faLayerGroup, edit: 'Edit the category', tab: 'Categories', note: 'By name.', search: 'Search categories', empty: 'No bazar categories yet.' },
  { kind: 'units', title: 'Add a measurement unit', subtitle: 'How an item is measured.', button: 'Add Unit', label: 'Add unit', field: 'Unit name', save: 'Save unit', icon: faScaleBalanced, edit: 'Edit the unit', tab: 'Units', note: 'By name.', search: 'Search units', empty: 'No measurement units yet.' },
];

/**
 * Bazar Management: the Org Admin keeps three lists for the canteen, the bazar items, the bazar
 * categories and the measurement units, each written in and saved on its own; an item is added
 * under one of the categories. The manager picks from the lists when writing up the bazar, so
 * every day's bazar reads the same way. Each list's Add button opens its adder sheet; the three
 * buttons sit side by side. Under them three small pills pick which list the one table shows (the
 * items first), and each row's icons edit the entry or take it off.
 */
export default function BazarManagement() {
  const action = useAction();
  const items = useBazarList('items', action);
  // an item shows its category's name, so a category change reloads the items
  const categories = useBazarList('categories', action, () => items.reload());
  const units = useBazarList('units', action);
  const [help, setHelp] = useState(null);
  const [adding, setAdding] = useState(null);
  const [shown, setShown] = useState('items');
  const lists = { items, categories, units };
  const open = ADDERS.find((adder) => adder.kind === adding);
  const view = ADDERS.find((adder) => adder.kind === shown);
  const edited = ADDERS.find((adder) => lists[adder.kind].editing);

  // every adder sheet opens clean: no name and no mark left from the last try
  const openAdder = (kind) => {
    lists[kind].reset();
    setAdding(kind);
  };
  const count = (list) => (list.data ? list.entries.length : '—');

  // a category taken off the list cannot stay picked on the item form
  if (items.adder.category && categories.data && !categories.entries.some((entry) => String(entry.id) === items.adder.category)) {
    items.adder.setCategory('');
  }

  return (
    <>
      <Card title="Bazar Management summary" subtitle="The items, categories and units your manager can pick when writing up the bazar.">
        <ErrorNote error={items.error ?? categories.error ?? units.error} />
        <div className="stats member-stats">
          <Stat label="Bazar items" value={count(items)} tone="accent" />
          <Stat label="Categories" value={count(categories)} />
          <Stat label="Units" value={count(units)} />
          <Stat label="Last item" value={newest(items.entries)?.name ?? '—'} />
          <div className="stat stat-last">
            <StatBody label="Last category" title={newest(categories.entries)?.name ?? ''}>{newest(categories.entries)?.name ?? '—'}</StatBody>
          </div>
        </div>
      </Card>

      <div className="bazar-pair bazar-forms">
        {ADDERS.map((adder) => (
          <Card key={adder.kind} title={adder.title} subtitle={adder.subtitle}>
            <button type="button" className="members-add" onClick={() => openAdder(adder.kind)}>{adder.button}</button>
          </Card>
        ))}
      </div>

      <div className="bazar-tables bazar-one">
        <Card title="Bazar lists" subtitle={`${view.note} The pen edits one, the bin removes it.`}>
          <NameTable
            key={shown}
            list={lists[shown]}
            empty={view.empty}
            grouped={shown === 'items'}
            search={view.search}
            tools={(
              <PillSwitch
                label="Which list"
                value={shown}
                onChange={setShown}
                options={ADDERS.map((adder) => ({ key: adder.kind, label: adder.tab, icon: adder.icon, count: count(lists[adder.kind]) }))}
              />
            )}
          />
        </Card>
      </div>

      {open && (
        <Sheet label={open.label} title={open.title} onClose={() => setAdding(null)}>
          <NameForm
            kind={open.kind}
            fields={lists[open.kind].adder}
            label={open.field}
            icon={open.icon}
            button={open.save}
            busy={action.busy}
            onHint={setHelp}
            onSubmit={lists[open.kind].add}
            onSaved={() => setAdding(null)}
            categories={open.kind === 'items' ? categories.entries : undefined}
          />
        </Sheet>
      )}

      {edited && (
        <Sheet label={edited.edit} title={edited.edit} onClose={lists[edited.kind].stopEdit}>
          <NameForm
            kind={edited.kind}
            fields={lists[edited.kind].editor}
            label={edited.field}
            icon={edited.icon}
            button="Save changes"
            busy={action.busy}
            onHint={setHelp}
            onSubmit={lists[edited.kind].save}
            categories={edited.kind === 'items' ? categories.entries : undefined}
          />
        </Sheet>
      )}

      {help !== null && <AuthHintSheet sheet={BAZAR_HINTS[help]} onClose={() => setHelp(null)} />}

      <ActionOverlays action={action} label="Bazar list" waiting="Saving the bazar list." />
    </>
  );
}
