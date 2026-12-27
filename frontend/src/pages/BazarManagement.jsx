import { Fragment, useState } from 'react';
import { faBasketShopping, faLayerGroup, faScaleBalanced, faTags, faTrash } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import { Sheet } from '../components/StaffSheet';
import { Card, ErrorNote, Stat, Table } from '../components/ui';
import { api } from '../lib/api';
import { BAZAR_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/** The entry written in last: the one with the highest id. */
const newest = (entries) => entries.reduce((last, entry) => (!last || entry.id > last.id ? entry : last), null);

/** The result message keys of each list's add and remove. */
const OPS = {
  items: { add: 'bazarItemAdd', remove: 'bazarItemRemove' },
  units: { add: 'bazarUnitAdd', remove: 'bazarUnitRemove' },
  categories: { add: 'bazarCategoryAdd', remove: 'bazarCategoryRemove' },
};

/**
 * One of the canteen's three bazar lists (items, units or categories): what the server holds, the
 * name being written, and whether that name is marked wrong. An item also carries the category
 * picked for it. Add checks the fields first (a blank name, a name already on the list in any case,
 * an item with no category) and marks the field instead of printing a message. `onChange` runs
 * after an add or a remove, for a list whose changes show on another.
 */
function useBazarList(kind, action, onChange) {
  const { data, error, reload } = useApi(`/admin/bazar-${kind}`);
  const [name, setName] = useState('');
  const [wrong, setWrong] = useState(false);
  const [category, setCategory] = useState('');
  const [categoryWrong, setCategoryWrong] = useState(false);
  const entries = data?.entries ?? [];
  const needsCategory = kind === 'items';

  const onName = (event) => {
    setName(event.target.value);
    setWrong(false);
  };

  const onCategory = (event) => {
    setCategory(event.target.value);
    setCategoryWrong(false);
  };

  /** A fresh start for the adder sheet: no name and no marks; the picked category stays. */
  const reset = () => {
    setName('');
    setWrong(false);
    setCategoryWrong(false);
  };

  /** Saves the entry; true once it is on the list, so the sheet can close. */
  const add = async () => {
    const clean = name.trim();
    const badName = !clean || entries.some((entry) => entry.name.toLowerCase() === clean.toLowerCase());
    const badCategory = needsCategory && !category;
    if (badName || badCategory) {
      setWrong(badName);
      setCategoryWrong(badCategory);
      return false;
    }
    const body = needsCategory ? { name: clean, bazar_category_id: Number(category) } : { name: clean };
    const result = await action.run(OPS[kind].add, () => api(`/admin/bazar-${kind}`, { method: 'POST', body }));
    if (!result.ok) {
      // the server names the field it refused: that field takes the mark
      const errors = result.failure?.payload?.errors ?? {};
      setWrong(Boolean(errors.name));
      setCategoryWrong(Boolean(errors.bazar_category_id));
      return false;
    }
    // the category stays picked: the next item is often of the same kind
    setName('');
    await reload();
    onChange?.();
    return true;
  };

  const remove = async (entry) => {
    const result = await action.run(OPS[kind].remove, () => api(`/admin/bazar-${kind}/${entry.id}`, { method: 'DELETE' }));
    if (!result.ok) return;
    await reload();
    onChange?.();
  };

  return {
    kind, data, error, entries, reload, name, wrong, onName, category, categoryWrong, onCategory, setCategory, reset, add, remove,
  };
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
 * A list's adder form, in its sheet: the name, then its Save button. The item form also picks the
 * item's category from the category list. Each field's icon opens its hint sheet. `onSaved` runs
 * once the entry is on the list.
 */
function NameForm({ list, label, icon, button, busy, onHint, onSaved, categories }) {
  const submit = async (event) => {
    event.preventDefault();
    if (await list.add()) onSaved();
  };
  return (
    <form className="bazar-name-form" onSubmit={submit} noValidate>
      <div className="field">
        <div className="field-wrap">
          <HintIcon hint={list.kind} icon={icon} onHint={onHint} />
          <input
            type="text"
            aria-label={label}
            title={label}
            placeholder={label}
            maxLength={60}
            aria-invalid={list.wrong}
            value={list.name}
            onChange={list.onName}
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
              aria-invalid={list.categoryWrong}
              value={list.category}
              onChange={list.onCategory}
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

/** A row of a list's table: its number, the name, and the remove icon. */
function EntryRow({ list, entry, number }) {
  return (
    <tr>
      <td>{number}</td>
      <td>{entry.name}</td>
      <td className="row-actions">
        <span
          className="row-icon"
          role="button"
          tabIndex={0}
          aria-label={`Remove ${entry.name}`}
          title={`Remove ${entry.name}`}
          onClick={() => list.remove(entry)}
          onKeyDown={activate(() => list.remove(entry))}
        >
          <FontAwesomeIcon icon={faTrash} aria-hidden="true" />
        </span>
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

/** A list's table: Sl, the name, and a remove icon on each row; the items grouped by category. */
function NameTable({ list, column, empty, grouped }) {
  const head = ['Sl', column, 'Action'];
  let number = 0;
  return (
    <Table head={head} className="table-scroll bazar-table">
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

/** The three adders: the card and button on the page, and the sheet the button opens. */
const ADDERS = [
  { kind: 'items', title: 'Add a bazar item', subtitle: 'Its name and its category.', button: 'Add Item', label: 'Add item', field: 'Item name', save: 'Save item', icon: faBasketShopping },
  { kind: 'categories', title: 'Add a category', subtitle: 'A group for bazar items.', button: 'Add Category', label: 'Add category', field: 'Category name', save: 'Save category', icon: faLayerGroup },
  { kind: 'units', title: 'Add a measurement unit', subtitle: 'How an item is measured.', button: 'Add Unit', label: 'Add unit', field: 'Unit name', save: 'Save unit', icon: faScaleBalanced },
];

/**
 * Bazar Management: the Org Admin keeps three lists for the canteen, the bazar items, the bazar
 * categories and the measurement units, each written in and saved on its own; an item is added
 * under one of the categories. The manager picks from the lists when writing up the bazar, so
 * every day's bazar reads the same way. Each list's Add button opens its adder sheet; the three
 * buttons sit side by side, and the three tables side by side under them.
 */
export default function BazarManagement() {
  const action = useAction();
  const items = useBazarList('items', action);
  // an item shows its category's name, so a category change reloads the items
  const categories = useBazarList('categories', action, () => items.reload());
  const units = useBazarList('units', action);
  const [help, setHelp] = useState(null);
  const [adding, setAdding] = useState(null);
  const lists = { items, categories, units };
  const open = ADDERS.find((adder) => adder.kind === adding);

  // every adder sheet opens clean: no name and no mark left from the last try
  const openAdder = (kind) => {
    lists[kind].reset();
    setAdding(kind);
  };
  const count = (list) => (list.data ? list.entries.length : '—');

  // a category taken off the list cannot stay picked on the item form
  if (items.category && categories.data && !categories.entries.some((entry) => String(entry.id) === items.category)) {
    items.setCategory('');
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
            <span className="stat-label">Last category</span>
            <strong title={newest(categories.entries)?.name ?? ''}>{newest(categories.entries)?.name ?? '—'}</strong>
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

      <div className="bazar-pair bazar-tables">
        <Card title="Bazar items" subtitle="By category. The icon removes one.">
          <NameTable list={items} column="Item" empty="No bazar items yet." grouped />
        </Card>
        <Card title="Bazar categories" subtitle="By name. The icon removes one.">
          <NameTable list={categories} column="Category" empty="No bazar categories yet." />
        </Card>
        <Card title="Measurement units" subtitle="By name. The icon removes one.">
          <NameTable list={units} column="Unit" empty="No measurement units yet." />
        </Card>
      </div>

      {open && (
        <Sheet label={open.label} title={open.title} onClose={() => setAdding(null)}>
          <NameForm
            list={lists[open.kind]}
            label={open.field}
            icon={open.icon}
            button={open.save}
            busy={action.busy}
            onHint={setHelp}
            onSaved={() => setAdding(null)}
            categories={open.kind === 'items' ? categories.entries : undefined}
          />
        </Sheet>
      )}

      {help !== null && <AuthHintSheet sheet={BAZAR_HINTS[help]} onClose={() => setHelp(null)} />}

      <ActionOverlays action={action} label="Bazar list" waiting="Saving the bazar list." />
    </>
  );
}
