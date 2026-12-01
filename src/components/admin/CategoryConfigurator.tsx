import { useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  Link2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { FIELD_LIMITS, validateFieldMaxLength } from '@shared/field-limits';
import { CATEGORY_PRESETS, getResolvedCategorySchema, slugify } from '@shared/presets';
import type {
  CategoryLayout,
  CategoryPreset,
  CategorySection,
  CustomFieldDef,
  CustomFieldPlacement,
  CustomFieldType,
} from '@shared/types';
import CharCounter from '@/components/ui/CharCounter';

interface CategoryConfiguratorProps {
  mode: 'create' | 'edit';
  existingIds: string[];
  initialSection?: CategorySection;
  saving: boolean;
  onCancel?: () => void;
  onSubmit: (section: CategorySection) => Promise<boolean | void>;
}

const FIELD_TYPE_OPTIONS: { value: CustomFieldType; label: string }[] = [
  { value: 'text', label: 'Short Text' },
  { value: 'textarea', label: 'Long Text' },
  { value: 'number', label: 'Number' },
  { value: 'period', label: 'Date / Period' },
  { value: 'date', label: 'Date Picker' },
  { value: 'url', label: 'URL / Link' },
  { value: 'slider', label: 'Slider (1-100%)' },
  { value: 'tags', label: 'Comma Tags' },
];

const PLACEMENT_OPTIONS: { value: CustomFieldPlacement; label: string }[] = [
  { value: 'left', label: 'Left Column' },
  { value: 'inline', label: 'Under Title' },
  { value: 'badge', label: 'Pill Badges' },
  { value: 'body', label: 'Detail Row' },
  { value: 'bar', label: 'Progress Bar' },
];

const QUICK_FIELD_CHIPS: {
  chipLabel: string;
  field: Omit<CustomFieldDef, 'key'> & { preferredKey: string };
}[] = [
  {
    chipLabel: '+ Date / Period',
    field: {
      preferredKey: 'meta',
      label: 'Date / Period',
      type: 'period',
      placeholder: 'Jan 2025 - Present',
      placement: 'left',
    },
  },
  {
    chipLabel: '+ Organization',
    field: {
      preferredKey: 'subtitle',
      label: 'Organization / Publisher',
      type: 'text',
      placeholder: 'Company or institution',
      placement: 'inline',
    },
  },
  {
    chipLabel: '+ Location',
    field: {
      preferredKey: 'location',
      label: 'Location',
      type: 'text',
      placeholder: 'City / Remote',
      placement: 'inline',
    },
  },
  {
    chipLabel: '+ Tags',
    field: {
      preferredKey: 'tags',
      label: 'Tags',
      type: 'tags',
      placeholder: 'React, TypeScript, API',
      placement: 'badge',
    },
  },
  {
    chipLabel: '+ Progress Slider',
    field: {
      preferredKey: 'rating',
      label: 'Level / Score',
      type: 'slider',
      placement: 'bar',
    },
  },
  {
    chipLabel: '+ Date',
    field: {
      preferredKey: 'date',
      label: 'Date',
      type: 'date',
      placement: 'left',
    },
  },
];

function defaultPlacementForType(type: CustomFieldType): CustomFieldPlacement {
  if (type === 'slider') return 'bar';
  if (type === 'tags') return 'badge';
  if (type === 'date' || type === 'period') return 'left';
  if (type === 'textarea') return 'body';
  return 'inline';
}

function makeUniqueFieldKey(
  baseLabel: string,
  currentFields: CustomFieldDef[],
  excludeIndex?: number
): string {
  const base = slugify(baseLabel || 'field').replace(/-([a-z])/g, (_, c: string) =>
    c.toUpperCase()
  );
  const safeBase = /^[a-zA-Z]/.test(base) ? base : `field${base}`;
  const used = new Set(
    currentFields.filter((_, idx) => idx !== excludeIndex).map((f) => f.key.toLowerCase())
  );
  if (!used.has(safeBase.toLowerCase())) return safeBase;
  let counter = 2;
  while (used.has(`${safeBase}${counter}`.toLowerCase())) {
    counter++;
  }
  return `${safeBase}${counter}`;
}

export default function CategoryConfigurator({
  mode,
  existingIds,
  initialSection,
  saving,
  onCancel,
  onSubmit,
}: CategoryConfiguratorProps) {
  const resolvedInitial = getResolvedCategorySchema(initialSection);
  const initialPresetId: CategoryLayout | 'blank' | null =
    mode === 'edit' && initialSection ? initialSection.layout || 'timeline' : null;

  const [name, setName] = useState(initialSection?.label || '');
  const [slugInput, setSlugInput] = useState(initialSection?.id || '');
  const [selectedPreset, setSelectedPreset] = useState<CategoryLayout | 'blank' | null>(
    initialPresetId
  );
  const [layout, setLayout] = useState<CategoryLayout>(resolvedInitial.layout);
  const [titleLabel, setTitleLabel] = useState(
    mode === 'edit' ? resolvedInitial.titleLabel : 'Title'
  );
  const [fields, setFields] = useState<CustomFieldDef[]>(
    mode === 'edit' ? resolvedInitial.fields : []
  );
  const [enableBody, setEnableBody] = useState(resolvedInitial.enableBody);
  const [bodyLabel, setBodyLabel] = useState(resolvedInitial.bodyLabel);
  const [enableLinks, setEnableLinks] = useState(resolvedInitial.enableLinks);
  const [enableImages, setEnableImages] = useState(resolvedInitial.enableImages);
  const [imagesDisplay, setImagesDisplay] = useState<'gallery' | 'icon'>(
    resolvedInitial.imagesDisplay
  );
  const [formError, setFormError] = useState('');

  const showStep2 = mode === 'edit' || selectedPreset !== null;

  const applyPreset = (preset: CategoryPreset) => {
    setFormError('');
    setSelectedPreset(preset.id);
    setLayout(preset.layout);
    setTitleLabel(preset.titleLabel);
    setFields(preset.fields.map((f) => ({ ...f })));
    setEnableBody(preset.enableBody);
    setBodyLabel(preset.bodyLabel);
    setEnableLinks(preset.enableLinks);
    setEnableImages(preset.enableImages);
    setImagesDisplay(preset.imagesDisplay);
  };

  const addQuickField = (chip: (typeof QUICK_FIELD_CHIPS)[number]) => {
    const used = new Set(fields.map((f) => f.key.toLowerCase()));
    let key = chip.field.preferredKey;
    if (used.has(key.toLowerCase())) {
      key = makeUniqueFieldKey(chip.field.label, fields);
    }
    setFields((prev) => [
      ...prev,
      {
        key,
        label: chip.field.label,
        type: chip.field.type,
        placeholder: chip.field.placeholder || '',
        placement: chip.field.placement,
        required: false,
        showLabelOnSite: false,
      },
    ]);
  };

  const addBlankField = () => {
    const key = makeUniqueFieldKey(`field-${fields.length + 1}`, fields);
    setFields((prev) => [
      ...prev,
      {
        key,
        label: `Custom Field ${prev.length + 1}`,
        type: 'text',
        placeholder: 'Enter value...',
        placement: 'inline',
        required: false,
        showLabelOnSite: true,
      },
    ]);
  };

  const updateField = (idx: number, patch: Partial<CustomFieldDef>) => {
    setFields((prev) =>
      prev.map((f, i) => {
        if (i !== idx) return f;
        const next = { ...f, ...patch };
        if (patch.type && !patch.placement) {
          next.placement = defaultPlacementForType(patch.type);
        }
        return next;
      })
    );
  };

  const moveField = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= fields.length) return;
    setFields((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const removeField = (idx: number) => {
    setFields((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Category name is required.');
      return;
    }

    const nameErr = validateFieldMaxLength('Category Name', cleanName, FIELD_LIMITS.categoryName);
    if (nameErr) {
      setFormError(nameErr);
      return;
    }

    if (mode === 'create' && !selectedPreset) {
      setFormError('Choose a Starter Style Template below to continue to Step 2.');
      return;
    }

    const rawSlugTrimmed = slugInput.trim();
    if (mode === 'create' && rawSlugTrimmed.length > FIELD_LIMITS.categorySlug) {
      setFormError(`Slug ID cannot exceed ${FIELD_LIMITS.categorySlug} characters.`);
      return;
    }

    const titleErr = validateFieldMaxLength(
      'Primary Title Label',
      titleLabel.trim(),
      FIELD_LIMITS.categoryTitleLabel
    );
    if (titleErr) {
      setFormError(titleErr);
      return;
    }

    const bodyLabelErr = validateFieldMaxLength(
      'Description Input Label',
      bodyLabel.trim(),
      FIELD_LIMITS.categoryBodyLabel
    );
    if (bodyLabelErr) {
      setFormError(bodyLabelErr);
      return;
    }

    const id =
      mode === 'edit' && initialSection
        ? initialSection.id
        : slugify(rawSlugTrimmed || cleanName).slice(0, FIELD_LIMITS.categorySlug);
    if (mode === 'create' && existingIds.includes(id)) {
      setFormError(`A category with ID "${id}" already exists.`);
      return;
    }

    const cleanedFields: CustomFieldDef[] = [];
    const seenKeys = new Set<string>();

    for (const field of fields) {
      const label = field.label.trim();
      if (!label) continue;
      const fieldLabelErr = validateFieldMaxLength(
        `Field label "${label.slice(0, 20)}"`,
        label,
        FIELD_LIMITS.customFieldLabel
      );
      if (fieldLabelErr) {
        setFormError(fieldLabelErr);
        return;
      }
      const placeholder = field.placeholder?.trim() || '';
      const phErr = validateFieldMaxLength(
        `Placeholder for "${label}"`,
        placeholder,
        FIELD_LIMITS.customFieldPlaceholder
      );
      if (phErr) {
        setFormError(phErr);
        return;
      }
      let key = field.key.trim() || makeUniqueFieldKey(label, cleanedFields);
      if (seenKeys.has(key.toLowerCase())) {
        key = makeUniqueFieldKey(label, cleanedFields);
      }
      seenKeys.add(key.toLowerCase());
      cleanedFields.push({
        key,
        label,
        type: field.type,
        ...(placeholder ? { placeholder } : {}),
        ...(field.required ? { required: true } : {}),
        placement: field.placement || defaultPlacementForType(field.type),
        ...(field.showLabelOnSite ? { showLabelOnSite: true } : {}),
      });
    }

    const result = await onSubmit({
      id,
      label: cleanName,
      kind: 'custom',
      visible: initialSection?.visible ?? true,
      layout,
      titleLabel: titleLabel.trim() || 'Title',
      fields: cleanedFields,
      enableBody,
      bodyLabel: bodyLabel.trim() || 'Description (Markdown)',
      enableLinks,
      enableImages,
      imagesDisplay,
    });

    if (mode === 'create' && result !== false) {
      setName('');
      setSlugInput('');
      setSelectedPreset(null);
      setTitleLabel('Title');
      setFields([]);
    }
  };

  const previewLeft = fields.filter((f) => f.placement === 'left');
  const previewInline = fields.filter((f) => f.placement === 'inline');
  const previewBadges = fields.filter((f) => f.placement === 'badge');
  const previewBars = fields.filter((f) => f.placement === 'bar' || f.type === 'slider');
  const previewBodyFields = fields.filter((f) => f.placement === 'body' && f.type !== 'slider');

  return (
    <form onSubmit={handleFormSubmit} className="flex flex-col gap-5 min-w-0">
      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-500 [overflow-wrap:anywhere]"
        >
          {formError}
        </div>
      )}

      {/* Step 1: Name, Slug, Primary Title Label */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1 text-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="cat-name-input" className="font-medium text-headings">
              Category Name
            </label>
            <CharCounter current={name.length} max={FIELD_LIMITS.categoryName} />
          </div>
          <input
            id="cat-name-input"
            type="text"
            value={name}
            maxLength={FIELD_LIMITS.categoryName}
            onChange={(e) => setName(e.target.value.slice(0, FIELD_LIMITS.categoryName))}
            placeholder="e.g. Books, Projects, Certifications"
            required
            className="w-full rounded-xl border border-border bg-transparent px-3 py-2 text-sm text-headings focus:border-headings focus:outline-none"
          />
        </div>

        <div className="flex flex-col gap-1 text-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="cat-slug-input" className="font-medium text-headings">
              Slug ID
            </label>
            {mode !== 'edit' && (
              <CharCounter current={slugInput.length} max={FIELD_LIMITS.categorySlug} />
            )}
          </div>
          {mode === 'edit' && initialSection ? (
            <div className="rounded-xl border border-border/60 bg-muted-foreground/10 px-3 py-2 text-sm font-mono text-muted-foreground [overflow-wrap:anywhere]">
              {initialSection.id}
            </div>
          ) : (
            <input
              id="cat-slug-input"
              type="text"
              value={slugInput}
              maxLength={FIELD_LIMITS.categorySlug}
              onChange={(e) => setSlugInput(e.target.value.slice(0, FIELD_LIMITS.categorySlug))}
              placeholder={name ? slugify(name).slice(0, FIELD_LIMITS.categorySlug) : 'auto-from-name'}
              className="w-full rounded-xl border border-border bg-transparent px-3 py-2 text-sm text-headings focus:border-headings focus:outline-none"
            />
          )}
        </div>

        <div className="flex flex-col gap-1 text-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="cat-title-label-input" className="font-medium text-headings">
              Primary Title Label
            </label>
            <CharCounter current={titleLabel.length} max={FIELD_LIMITS.categoryTitleLabel} />
          </div>
          <input
            id="cat-title-label-input"
            type="text"
            value={titleLabel}
            maxLength={FIELD_LIMITS.categoryTitleLabel}
            onChange={(e) =>
              setTitleLabel(e.target.value.slice(0, FIELD_LIMITS.categoryTitleLabel))
            }
            placeholder="Title / Project Name / Book Title"
            className="w-full rounded-xl border border-border bg-transparent px-3 py-2 text-sm text-headings focus:border-headings focus:outline-none"
          />
        </div>
      </div>

      {/* Step 1 Template Picker */}
      <div className="flex flex-col gap-2 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-headings">
            <Sparkles className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            {mode === 'create' ? 'Starter Style Template' : 'Apply Starter Template (optional)'}
          </span>
          <span className="text-[11px] text-muted-foreground">
            {mode === 'create' && !showStep2
              ? 'Step 1 of 2 · Pick a template to continue'
              : 'Click any template to switch starter fields'}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:grid-cols-3">
          {CATEGORY_PRESETS.map((preset) => {
            const isActive = selectedPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all cursor-pointer min-w-0 ${
                  isActive
                    ? 'border-headings bg-muted-foreground/15 ring-1 ring-headings/30'
                    : 'border-border/80 hover:border-headings/40 hover:bg-muted-foreground/10'
                }`}
              >
                <span className="text-xs font-semibold text-headings [overflow-wrap:anywhere]">
                  {preset.label}
                </span>
                <span className="mt-0.5 text-[11px] text-muted-foreground leading-snug [overflow-wrap:anywhere]">
                  {preset.description}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Progressive Disclosure after Template Selection */}
      {showStep2 && (
        <div
          data-testid="category-step-2"
          className="animate-step-reveal flex flex-col gap-5 border-t border-border/60 pt-5"
        >
          {mode === 'create' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Step 2 of 2 · Customize fields, options &amp; preview
              </span>
              <button
                type="button"
                onClick={() => setSelectedPreset(null)}
                className="text-xs text-muted-foreground underline hover:text-headings cursor-pointer"
              >
                Collapse options
              </button>
            </div>
          )}

          {/* Item Fields Builder */}
          <div className="flex flex-col gap-3 rounded-xl border border-border/80 p-3.5 sm:p-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="text-xs font-semibold text-headings">
                  Item Fields ({fields.length + 1})
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Decide exactly which inputs appear in the form and where they show on the
                  homepage.
                </p>
              </div>
              <button
                type="button"
                onClick={addBlankField}
                className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-headings transition-colors hover:bg-muted-foreground/20 cursor-pointer shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Custom Field
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-muted-foreground/10 px-3 py-2 text-xs min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="rounded-full bg-headings px-2 py-0.5 text-[10px] font-medium text-background shrink-0">
                  Primary
                </span>
                <span className="font-medium text-headings [overflow-wrap:anywhere]">
                  {titleLabel.trim() || 'Title'}
                </span>
              </div>
              <span className="text-[11px] text-muted-foreground">
                Always required &amp; generates slug
              </span>
            </div>

            {fields.length > 0 ? (
              <div className="flex flex-col gap-2.5 min-w-0">
                {fields.map((field, idx) => (
                  <div
                    key={field.key}
                    className="flex flex-col gap-2 rounded-xl border border-border/80 bg-background/60 p-3 min-w-0"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                      <div className="sm:col-span-4 flex flex-col gap-1 text-[11px] min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-muted-foreground">Field Label</span>
                          <CharCounter
                            current={field.label.length}
                            max={FIELD_LIMITS.customFieldLabel}
                          />
                        </div>
                        <input
                          type="text"
                          value={field.label}
                          maxLength={FIELD_LIMITS.customFieldLabel}
                          onChange={(e) =>
                            updateField(idx, {
                              label: e.target.value.slice(0, FIELD_LIMITS.customFieldLabel),
                            })
                          }
                          placeholder="e.g. Client / Score"
                          aria-label={`Field label ${idx + 1}`}
                          className="w-full rounded-lg border border-border bg-transparent px-2.5 py-1.5 text-xs text-headings focus:border-headings focus:outline-none"
                        />
                      </div>

                      <label className="sm:col-span-3 flex flex-col gap-1 text-[11px] min-w-0">
                        <span className="text-muted-foreground">Input Type</span>
                        <select
                          value={field.type}
                          onChange={(e) =>
                            updateField(idx, { type: e.target.value as CustomFieldType })
                          }
                          className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-headings focus:border-headings focus:outline-none"
                        >
                          {FIELD_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="sm:col-span-3 flex flex-col gap-1 text-[11px] min-w-0">
                        <span className="text-muted-foreground">Website Position</span>
                        <select
                          value={field.placement || defaultPlacementForType(field.type)}
                          onChange={(e) =>
                            updateField(idx, {
                              placement: e.target.value as CustomFieldPlacement,
                            })
                          }
                          className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-headings focus:border-headings focus:outline-none"
                        >
                          {PLACEMENT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="sm:col-span-2 flex items-end justify-end gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveField(idx, -1)}
                          className="rounded-full border border-border p-1.5 text-muted-foreground hover:text-headings disabled:opacity-30 cursor-pointer"
                          aria-label="Move field up"
                          title="Move up"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === fields.length - 1}
                          onClick={() => moveField(idx, 1)}
                          className="rounded-full border border-border p-1.5 text-muted-foreground hover:text-headings disabled:opacity-30 cursor-pointer"
                          aria-label="Move field down"
                          title="Move down"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeField(idx)}
                          className="rounded-full border border-border p-1.5 text-muted-foreground hover:border-red-500/40 hover:text-red-500 cursor-pointer"
                          aria-label="Remove field"
                          title="Remove field"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 min-w-0">
                      <div className="flex min-w-0 flex-1 items-center gap-2 basis-full sm:basis-auto">
                        <input
                          type="text"
                          value={field.placeholder || ''}
                          maxLength={FIELD_LIMITS.customFieldPlaceholder}
                          onChange={(e) =>
                            updateField(idx, {
                              placeholder: e.target.value.slice(
                                0,
                                FIELD_LIMITS.customFieldPlaceholder
                              ),
                            })
                          }
                          placeholder="Optional input hint / placeholder..."
                          aria-label={`Placeholder for ${field.label || `field ${idx + 1}`}`}
                          className="min-w-0 flex-1 rounded-lg border border-border/70 bg-transparent px-2.5 py-1 text-[11px] text-foreground placeholder:text-muted-foreground/70 focus:border-headings focus:outline-none"
                        />
                        <CharCounter
                          current={(field.placeholder || '').length}
                          max={FIELD_LIMITS.customFieldPlaceholder}
                        />
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => updateField(idx, { required: !field.required })}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
                            field.required
                              ? 'border-headings bg-headings text-background font-medium'
                              : 'border-border text-muted-foreground hover:text-headings'
                          }`}
                        >
                          {field.required && <Check className="h-2.5 w-2.5" />}
                          Required
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateField(idx, { showLabelOnSite: !field.showLabelOnSite })
                          }
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
                            field.showLabelOnSite
                              ? 'border-headings bg-headings text-background font-medium'
                              : 'border-border text-muted-foreground hover:text-headings'
                          }`}
                          title="Prefix value with label on the website (e.g. Score: 95)"
                        >
                          {field.showLabelOnSite && <Check className="h-2.5 w-2.5" />}
                          Show Label
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-border/70 p-3 text-center text-xs text-muted-foreground">
                No extra fields yet. Add fields quickly using the chips below or click &ldquo;Add
                Custom Field&rdquo;.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-muted-foreground mr-1">Quick add:</span>
              {QUICK_FIELD_CHIPS.map((chip) => (
                <button
                  key={chip.chipLabel}
                  type="button"
                  onClick={() => addQuickField(chip)}
                  className="rounded-full border border-border/80 bg-muted-foreground/10 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-headings/50 hover:text-headings cursor-pointer"
                >
                  {chip.chipLabel}
                </button>
              ))}
            </div>
          </div>

          {/* Sections & Media Options */}
          <div className="flex flex-col gap-3 rounded-xl border border-border/80 p-4">
            <span className="text-xs font-semibold text-headings">
              Sections &amp; Media Options
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setEnableBody((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                  enableBody
                    ? 'border-headings bg-headings text-background font-medium'
                    : 'border-border text-muted-foreground hover:text-headings'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Markdown Description
              </button>

              <button
                type="button"
                onClick={() => setEnableLinks((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                  enableLinks
                    ? 'border-headings bg-headings text-background font-medium'
                    : 'border-border text-muted-foreground hover:text-headings'
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                Links Popover
              </button>

              <button
                type="button"
                onClick={() => setEnableImages((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                  enableImages
                    ? 'border-headings bg-headings text-background font-medium'
                    : 'border-border text-muted-foreground hover:text-headings'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Photos &amp; Lightbox
              </button>
            </div>

            {(enableBody || enableImages) && (
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                {enableBody && (
                  <div className="flex flex-col gap-1 text-[11px] min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="cat-body-label-input" className="text-muted-foreground">
                        Description Input Label
                      </label>
                      <CharCounter
                        current={bodyLabel.length}
                        max={FIELD_LIMITS.categoryBodyLabel}
                      />
                    </div>
                    <input
                      id="cat-body-label-input"
                      type="text"
                      value={bodyLabel}
                      maxLength={FIELD_LIMITS.categoryBodyLabel}
                      onChange={(e) =>
                        setBodyLabel(e.target.value.slice(0, FIELD_LIMITS.categoryBodyLabel))
                      }
                      placeholder="Description (Markdown)"
                      className="w-full rounded-lg border border-border bg-transparent px-2.5 py-1.5 text-xs text-headings focus:border-headings focus:outline-none"
                    />
                  </div>
                )}

                {enableImages && (
                  <div className="flex flex-col gap-1 text-[11px] min-w-0">
                    <span className="text-muted-foreground">Photo Display on Homepage</span>
                    <div className="inline-flex w-max max-w-full flex-wrap rounded-2xl sm:rounded-full border border-border p-0.5">
                      <button
                        type="button"
                        onClick={() => setImagesDisplay('gallery')}
                        className={`rounded-full px-3 py-1 text-xs transition-colors cursor-pointer ${
                          imagesDisplay === 'gallery'
                            ? 'bg-muted-foreground/30 text-headings font-medium'
                            : 'text-muted-foreground'
                        }`}
                      >
                        Gallery Thumbnails
                      </button>
                      <button
                        type="button"
                        onClick={() => setImagesDisplay('icon')}
                        className={`rounded-full px-3 py-1 text-xs transition-colors cursor-pointer ${
                          imagesDisplay === 'icon'
                            ? 'bg-muted-foreground/30 text-headings font-medium'
                            : 'text-muted-foreground'
                        }`}
                      >
                        Icon Next to Title
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Layout Preview */}
          <div className="rounded-xl border border-dashed border-border/80 bg-muted-foreground/5 p-3.5 min-w-0">
            <span className="mb-2 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Live Layout Preview
            </span>
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4 text-xs min-w-0">
              <div className="sm:w-24 sm:shrink-0 text-muted-foreground [overflow-wrap:anywhere]">
                {previewLeft.length > 0
                  ? previewLeft.map((f) => f.placeholder || f.label).join(' · ')
                  : '—'}
              </div>
              <div className="flex flex-1 flex-col gap-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="font-medium text-headings [overflow-wrap:anywhere]">
                    Sample {titleLabel.trim() || 'Title'}
                  </span>
                  {enableLinks && (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-border/70 bg-muted-foreground/15 text-[10px] text-muted-foreground shrink-0">
                      <Link2 className="h-2.5 w-2.5" />
                    </span>
                  )}
                  {enableImages && imagesDisplay === 'icon' && (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-border/70 bg-muted-foreground/15 text-[10px] text-muted-foreground shrink-0">
                      <ImageIcon className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>
                {previewInline.length > 0 && (
                  <div className="text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
                    {previewInline
                      .map((f) =>
                        f.showLabelOnSite ? `${f.label}: ${f.placeholder || 'Value'}` : f.label
                      )
                      .join(' · ')}
                  </div>
                )}
                {previewBars.length > 0 && (
                  <div className="mt-1 flex flex-col gap-1 max-w-xs w-full">
                    {previewBars.map((f) => (
                      <div key={f.key} className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 rounded-full bg-muted-foreground/20 overflow-hidden">
                          <div className="h-full w-4/5 rounded-full bg-headings" />
                        </div>
                        <span className="text-[10px] text-muted-foreground">80%</span>
                      </div>
                    ))}
                  </div>
                )}
                {previewBadges.length > 0 && (
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {previewBadges.map((f) => (
                      <span
                        key={f.key}
                        className="max-w-full rounded-full border border-border/70 bg-muted-foreground/15 px-2 py-0.5 text-[10px] text-foreground [overflow-wrap:anywhere]"
                      >
                        {f.placeholder || f.label}
                      </span>
                    ))}
                  </div>
                )}
                {previewBodyFields.length > 0 && (
                  <div className="text-[11px] text-foreground/80 [overflow-wrap:anywhere]">
                    {previewBodyFields
                      .map((f) => `${f.label}: ${f.placeholder || 'Sample'}`)
                      .join(' · ')}
                  </div>
                )}
                {enableBody && (
                  <p className="text-[11px] text-muted-foreground/90 [overflow-wrap:anywhere]">
                    {bodyLabel.trim() || 'Markdown description'} appears here...
                  </p>
                )}
                {enableImages && imagesDisplay === 'gallery' && (
                  <div className="mt-1 h-8 w-16 rounded border border-border/70 bg-muted-foreground/15 flex items-center justify-center text-[10px] text-muted-foreground">
                    Photo
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1 rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground hover:text-headings cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-full bg-headings px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <FolderPlus className="h-4 w-4" />
              {saving
                ? 'Saving...'
                : mode === 'edit'
                ? 'Save Category Settings'
                : 'Create Category'}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
