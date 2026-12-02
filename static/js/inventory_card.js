// Accounting inventory card (form 0504031), shared by warehouse and accounting pages.
const InventoryCard = (() => {
  const inputClass = 'w-full rounded-xl border border-slate-700/50 px-3 py-2 text-sm';
  const labelClass = 'block text-xs font-medium text-slate-500 mb-1';
  let dirty = false;
  let saving = false;

  const viewSections = [
    ['Шапка карточки', [
      ['Номер карточки', 'card_number'], ['Наименование (полное)', 'full_name'],
      ['Назначение объекта', 'purpose'], ['Организация-изготовитель (поставщик)', 'manufacturer'],
      ['Вид объекта', 'object_type'], ['Амортизационная группа', 'amortization_group'],
      ['ОКПО', 'okpo'], ['Номер счёта', 'account_number'],
      ['Номер аналитической группы', 'analytic_group_number'], ['Дата открытия', 'opening_date'],
      ['Ответственное лицо', 'responsible_person'],
    ]],
    ['1. Сведения об объекте', [
      ['Марка, модель', 'brand_model'], ['Заводской №', 'factory_number'],
      ['Реестровый №', 'registry_number'], ['Дата выпуска', 'release_date'],
      ['Дата ввода в эксплуатацию', 'commissioning_date'], ['Правообладание: вид права', 'right_kind'],
      ['Правообладание: дата', 'right_date'], ['Правообладание: номер', 'right_number'],
    ]],
    ['2. Стоимость и амортизация', [
      ['Первоначальная стоимость', 'initial_cost'], ['Балансовая стоимость', 'book_value'],
      ['Остаточная стоимость', 'residual_value'], ['СПИ, мес.', 'useful_life_months'],
      ['СПИ до', 'useful_life_until'], ['Норма месячная, %', 'monthly_rate'],
      ['Норма годовая, %', 'annual_rate'], ['Метод начисления', 'depreciation_method'],
      ['Начало начисления', 'depreciation_start'], ['Окончание', 'depreciation_end'],
      ['Сумма начисленной амортизации', 'accrued_depreciation'],
    ]],
    ['3. Принятие к учёту и выбытие', [
      ['Документ принятия', 'acceptance_document'], ['Дата принятия', 'acceptance_date'],
      ['Номер принятия', 'acceptance_number'], ['Документ выбытия', 'disposal_document'],
      ['Дата выбытия', 'disposal_date'], ['Номер выбытия', 'disposal_number'],
      ['Причина списания', 'disposal_reason'],
    ]],
    ['4. Гарантийный талон', [
      ['Номер', 'warranty_number'], ['Дата', 'warranty_date'], ['Срок действия', 'warranty_until'],
    ]],
    ['5. Краткая характеристика', [
      ['Технические данные, состав, диапазоны измерений', 'short_characteristic'],
    ]],
    ['Заполнение', [
      ['Карточку заполнил (Ф.И.О.)', 'filled_by_name'], ['Должность', 'filled_by_position'],
    ]],
  ];

  const dateFields = new Set([
    'opening_date', 'release_date', 'commissioning_date', 'right_date', 'useful_life_until',
    'depreciation_start', 'depreciation_end', 'acceptance_date', 'disposal_date',
    'warranty_date', 'warranty_until',
  ]);

  function displayValue(name, raw) {
    const text = String(raw || '');
    if (dateFields.has(name) && /^\d{4}-\d{2}-\d{2}$/.test(text)) {
      const [year, month, day] = text.split('-');
      return `${day}.${month}.${year}`;
    }
    return text;
  }

  function viewHtml(data, options = {}) {
    if (!data?.filled) return '';
    const card = data.card || {};
    const sections = viewSections.map(([title, fields]) => {
      const rows = fields.filter(([, name]) => String(card[name] || '').trim()).map(([label, name]) =>
        `<div class="inv-card-value-row"><dt>${esc(label)}</dt><dd>${esc(displayValue(name, card[name])).replace(/\r?\n/g, '<br>')}</dd></div>`).join('');
      return rows ? `<section class="inv-card-value-section"><h4>${esc(title)}</h4><dl>${rows}</dl></section>` : '';
    }).join('');
    return `<div class="inv-card-values${options.compact ? ' is-compact' : ''}">${sections || '<p>Поля карточки пока не заполнены.</p>'}</div>`;
  }

  const value = (card, name, fallback = '') => esc(card[name] || fallback);

  function field(card, name, label, options = {}) {
    const { type = 'text', placeholder = '', max = 1000, span = '', inputmode = '' } = options;
    return `<label class="${span}"><span class="${labelClass}">${esc(label)}</span>
      <input class="${inputClass}" name="${name}" type="${type}" maxlength="${max}"
        ${inputmode ? `inputmode="${inputmode}"` : ''} value="${value(card, name)}" placeholder="${esc(placeholder)}"></label>`;
  }

  function selectField(card, name, label, choices, span = '') {
    return `<label class="${span}"><span class="${labelClass}">${esc(label)}</span>
      <select class="${inputClass}" name="${name}">${choices.map((choice) =>
        `<option value="${esc(choice)}" ${card[name] === choice ? 'selected' : ''}>${esc(choice)}</option>`).join('')}</select></label>`;
  }

  const section = (title, body) => `<fieldset class="inv-card-section"><legend>${esc(title)}</legend><div class="inv-card-grid">${body}</div></fieldset>`;

  function closeModal(force = false) {
    if (saving) { toast('Дождитесь завершения сохранения', 'warn'); return false; }
    if (!force && dirty && !confirm('Закрыть карточку без сохранения изменений?')) return false;
    dirty = false;
    editing = false;
    $('#modal').innerHTML = '';
    return true;
  }

  async function open(pointId, options = {}) {
    let data = options.initial;
    if (!data || data.point?.id !== pointId) {
      try {
        data = await Api.get(`/api/accounting/inventory-card?point_id=${encodeURIComponent(pointId)}`);
      } catch (e) {
        toast(e.message, 'warn');
        return;
      }
    }
    const point = data.point || { id: pointId };
    const card = { object_type: 'иное движимое', ...(data.card || {}) };
    if (!data.filled) card.full_name ||= point.accounting_name || '';
    const inventory = point.accounting_inventory || point.inventory_number || '';

    modal(`<div class="inv-card-modal">
      <div class="inv-card-title-row">
        <h2>Инвентарная карточка — АПК № ${esc(point.id)}${inventory ? ` (инв. № ${esc(inventory)})` : ''}</h2>
        <button type="button" data-inv-close class="inv-card-x" aria-label="Закрыть">×</button>
      </div>
      <form id="inventoryCardForm" autocomplete="off">
        ${section('Шапка карточки',
          field(card, 'card_number', 'Номер карточки', { max: 200 }) +
          field(card, 'full_name', 'Наименование (полное)', { placeholder: 'напр.: Система измерительная многоцелевая (Тип 3)', max: 1000, span: 'md:col-span-2' }) +
          field(card, 'purpose', 'Назначение объекта', { placeholder: 'для чего предназначен объект', max: 2000, span: 'md:col-span-3' }) +
          field(card, 'manufacturer', 'Организация-изготовитель (поставщик)', { max: 1000 }) +
          selectField(card, 'object_type', 'Вид объекта', ['иное движимое', 'особо ценное движимое', 'недвижимое']) +
          field(card, 'amortization_group', 'Аморт. группа', { max: 200 }) +
          field(card, 'okpo', 'ОКПО', { max: 200 }) +
          field(card, 'account_number', 'Номер счёта', { max: 200 }) +
          field(card, 'analytic_group_number', 'Номер аналит. группы', { max: 200 }) +
          field(card, 'opening_date', 'Дата открытия', { type: 'date', max: 20 }) +
          field(card, 'responsible_person', 'Ответственное лицо', { placeholder: 'Ф.И.О. полностью', max: 500, span: 'md:col-span-2' })
        )}
        ${section('1. Сведения об объекте',
          field(card, 'brand_model', 'Марка, модель', { max: 1000 }) +
          field(card, 'factory_number', 'Заводской №', { max: 300 }) +
          field(card, 'registry_number', 'Реестровый №', { max: 300 }) +
          field(card, 'release_date', 'Дата выпуска', { type: 'date', max: 20 }) +
          field(card, 'commissioning_date', 'Дата ввода в эксплуатацию', { type: 'date', max: 20, span: 'md:col-span-2' }) +
          field(card, 'right_kind', 'Правообладание: вид права', { max: 500 }) +
          field(card, 'right_date', 'Дата', { type: 'date', max: 20 }) +
          field(card, 'right_number', 'Номер', { max: 300 })
        )}
        ${section('2. Стоимость и амортизация',
          field(card, 'initial_cost', 'Первоначальная стоимость', { max: 100, inputmode: 'decimal' }) +
          field(card, 'book_value', 'Балансовая стоимость', { max: 100, inputmode: 'decimal' }) +
          field(card, 'residual_value', 'Остаточная стоимость', { max: 100, inputmode: 'decimal' }) +
          field(card, 'useful_life_months', 'СПИ, мес.', { max: 100, inputmode: 'numeric' }) +
          field(card, 'useful_life_until', 'СПИ до', { type: 'date', max: 20 }) +
          field(card, 'monthly_rate', 'Норма месячная, %', { max: 100, inputmode: 'decimal' }) +
          field(card, 'annual_rate', 'Норма годовая, %', { max: 100, inputmode: 'decimal' }) +
          field(card, 'depreciation_method', 'Метод начисления', { placeholder: 'линейным методом', max: 500 }) +
          field(card, 'depreciation_start', 'Начало начисления', { type: 'date', max: 20 }) +
          field(card, 'depreciation_end', 'Окончание', { type: 'date', max: 20 }) +
          field(card, 'accrued_depreciation', 'Сумма начисленной амортизации', { max: 100, inputmode: 'decimal' })
        )}
        ${section('3. Принятие к учёту и выбытие',
          field(card, 'acceptance_document', 'Документ: наименование', { placeholder: 'напр.: Решение № 99 от 30.12.2025', max: 1000 }) +
          field(card, 'acceptance_date', 'Дата', { type: 'date', max: 20 }) +
          field(card, 'acceptance_number', 'Номер', { max: 300 }) +
          field(card, 'disposal_document', 'Выбытие: документ', { max: 1000 }) +
          field(card, 'disposal_date', 'Дата', { type: 'date', max: 20 }) +
          field(card, 'disposal_number', 'Номер', { max: 300 }) +
          field(card, 'disposal_reason', 'Причина списания', { max: 1000, span: 'md:col-span-3' })
        )}
        ${section('4. Гарантийный талон',
          field(card, 'warranty_number', 'Номер', { max: 300 }) +
          field(card, 'warranty_date', 'Дата', { type: 'date', max: 20 }) +
          field(card, 'warranty_until', 'Срок действия', { type: 'date', max: 20 })
        )}
        <fieldset class="inv-card-section"><legend>5. Краткая характеристика</legend>
          <label><span class="${labelClass}">Технические данные, состав, диапазоны измерений</span>
            <textarea class="${inputClass} min-h-[110px]" name="short_characteristic" maxlength="12000" placeholder="состав, модификации, пределы погрешностей…">${value(card, 'short_characteristic')}</textarea></label>
        </fieldset>
        ${section('Заполнение',
          field(card, 'filled_by_name', 'Карточку заполнил (Ф.И.О.)', { max: 500, span: 'md:col-span-2' }) +
          field(card, 'filled_by_position', 'Должность', { max: 500 })
        )}
        <p data-inv-state class="text-sm text-slate-500 min-h-[20px]" aria-live="polite"></p>
        <div class="inv-card-actions">
          <button type="button" data-inv-cancel class="${btnGhost}">Отмена</button>
          <button type="submit" class="${btnPrimary}">Сохранить карточку</button>
        </div>
      </form>
    </div>`, { wide: true });

    dirty = false;
    const form = $('#inventoryCardForm');
    const state = form.querySelector('[data-inv-state]');
    form.addEventListener('input', () => { dirty = true; });
    $('#modal').querySelectorAll('[data-inv-close], [data-inv-cancel]').forEach((button) => {
      button.onclick = () => {
        if (closeModal() && options.onClose) options.onClose();
      };
    });
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (saving || !form.reportValidity()) return;
      // FormData ignores disabled controls. Read the values first, then lock
      // the form while the request is in flight.
      const payload = Object.fromEntries(new FormData(form).entries());
      saving = true;
      form.querySelectorAll('input, select, textarea, button').forEach((el) => { el.disabled = true; });
      state.textContent = 'Сохраняем карточку…';
      try {
        const saved = await Api.put(`/api/accounting/inventory-card?point_id=${encodeURIComponent(pointId)}`, {
          expected_revision: data.revision || 0,
          card: payload,
        });
        saved.point = point;
        dirty = false;
        saving = false;
        closeModal(true);
        if (options.onSaved) options.onSaved(saved);
        toast('Инвентарная карточка сохранена', 'ok');
      } catch (e) {
        state.textContent = e.message;
        toast(e.message, 'warn');
      } finally {
        saving = false;
        if (form.isConnected) form.querySelectorAll('input, select, textarea, button').forEach((el) => { el.disabled = false; });
      }
    };
  }

  const show = (v) => esc(v || '—').replace(/\r?\n/g, '<br>');
  const cells = (card, pairs) => pairs.map(([label, name]) => `<tr><th>${esc(label)}</th><td>${show(card[name])}</td></tr>`).join('');

  function exportWord(data) {
    if (!data?.filled) { toast('Сначала заполните и сохраните карточку', 'warn'); return; }
    const card = data.card || {};
    const point = data.point || {};
    const inventory = point.accounting_inventory || point.inventory_number || '';
    const block = (title, pairs) => `<h2>${esc(title)}</h2><table>${cells(card, pairs)}</table>`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
      @page{size:A4;margin:16mm}body{font-family:Arial,sans-serif;font-size:10pt;color:#111}h1{font-size:14pt;text-align:center;margin:0 0 12pt}h2{font-size:11pt;margin:12pt 0 4pt}table{border-collapse:collapse;width:100%}th,td{border:1px solid #777;padding:5px;vertical-align:top}th{width:38%;text-align:left;background:#eee}.meta{text-align:center;margin-bottom:10pt}
      </style></head><body><h1>Инвентарная карточка нефинансовых активов (ф. 0504031)</h1>
      <div class="meta">АПК № ${show(point.id)}${inventory ? ` · инв. № ${show(inventory)}` : ''}</div>
      ${block('Шапка карточки', [['Номер карточки','card_number'],['Наименование (полное)','full_name'],['Назначение объекта','purpose'],['Организация-изготовитель (поставщик)','manufacturer'],['Вид объекта','object_type'],['Амортизационная группа','amortization_group'],['ОКПО','okpo'],['Номер счёта','account_number'],['Номер аналитической группы','analytic_group_number'],['Дата открытия','opening_date'],['Ответственное лицо','responsible_person']])}
      ${block('1. Сведения об объекте', [['Марка, модель','brand_model'],['Заводской №','factory_number'],['Реестровый №','registry_number'],['Дата выпуска','release_date'],['Дата ввода в эксплуатацию','commissioning_date'],['Правообладание: вид права','right_kind'],['Правообладание: дата','right_date'],['Правообладание: номер','right_number']])}
      ${block('2. Стоимость и амортизация', [['Первоначальная стоимость','initial_cost'],['Балансовая стоимость','book_value'],['Остаточная стоимость','residual_value'],['СПИ, мес.','useful_life_months'],['СПИ до','useful_life_until'],['Норма месячная, %','monthly_rate'],['Норма годовая, %','annual_rate'],['Метод начисления','depreciation_method'],['Начало начисления','depreciation_start'],['Окончание','depreciation_end'],['Сумма начисленной амортизации','accrued_depreciation']])}
      ${block('3. Принятие к учёту и выбытие', [['Документ принятия','acceptance_document'],['Дата принятия','acceptance_date'],['Номер принятия','acceptance_number'],['Документ выбытия','disposal_document'],['Дата выбытия','disposal_date'],['Номер выбытия','disposal_number'],['Причина списания','disposal_reason']])}
      ${block('4. Гарантийный талон', [['Номер','warranty_number'],['Дата','warranty_date'],['Срок действия','warranty_until']])}
      ${block('5. Краткая характеристика', [['Технические данные, состав, диапазоны измерений','short_characteristic']])}
      ${block('Заполнение', [['Карточку заполнил (Ф.И.О.)','filled_by_name'],['Должность','filled_by_position']])}
      </body></html>`;
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `inventory-card-${String(point.id || 'apk').replace(/[^a-zA-Zа-яА-ЯёЁ0-9._-]+/g, '-')}.doc`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  return { open, exportWord, viewHtml, close: closeModal };
})();
