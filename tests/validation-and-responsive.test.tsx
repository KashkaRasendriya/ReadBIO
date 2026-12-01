// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBlankPortfolioBundle } from '../shared/defaults';
import {
  FIELD_LIMITS,
  getCustomFieldMaxLength,
  validateFieldMaxLength,
} from '../shared/field-limits';
import AdminDashboard from '../src/components/admin/AdminDashboard';
import CategoryConfigurator from '../src/components/admin/CategoryConfigurator';
import ItemEditor from '../src/components/admin/ItemEditor';
import OnboardingPage from '../src/components/onboarding/OnboardingPage';
import Author from '../src/components/ui/Author';
import CustomEntry from '../src/components/ui/CustomEntry';
import { LightboxProvider } from '../src/components/ui/LightboxProvider';
import SafeMarkdown from '../src/components/ui/SafeMarkdown';
import WorkExperience from '../src/components/ui/WorkExperience';
import { AuthStatusProvider } from '../src/hooks/useAuthStatus';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Proportional Form Limits, Real-time Counters & Responsive Wrapping', () => {
  it('computes proportional limits by custom field type and placement', () => {
    expect(
      getCustomFieldMaxLength({ key: 'meta', type: 'text', placement: 'left' })
    ).toBe(FIELD_LIMITS.customLeftText);
    expect(
      getCustomFieldMaxLength({ key: 'credentialId', type: 'text', placement: 'inline' })
    ).toBe(FIELD_LIMITS.customCredentialId);
    expect(
      getCustomFieldMaxLength({ key: 'notes', type: 'textarea', placement: 'body' })
    ).toBe(FIELD_LIMITS.customTextarea);
    expect(
      getCustomFieldMaxLength({ key: 'repo', type: 'url', placement: 'inline' })
    ).toBe(FIELD_LIMITS.customUrl);
    expect(
      getCustomFieldMaxLength({ key: 'techStack', type: 'tags', placement: 'badge' })
    ).toBe(FIELD_LIMITS.customTags);

    expect(validateFieldMaxLength('Title', 'abc', 5)).toBeNull();
    expect(validateFieldMaxLength('Title', 'abcdef', 5)).toContain('cannot exceed 5 characters');
  });

  it('displays real-time character counters and maxLength on Onboarding inputs', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          pinConfigured: false,
          pinSource: 'none',
          canInteractiveSetup: true,
          setupBlockedReason: null,
          storageMode: 'local',
          storageConfigured: true,
          authenticated: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <AuthStatusProvider>
          <OnboardingPage />
        </AuthStatusProvider>
      </MemoryRouter>
    );

    const pinInput = await screen.findByLabelText(/new studio pin/i);
    expect(pinInput).toHaveAttribute('maxlength', String(FIELD_LIMITS.pin));
    expect(screen.getAllByText(`0 / ${FIELD_LIMITS.pin}`)).toHaveLength(2);

    fireEvent.change(pinInput, { target: { value: 'StrongPin2026!' } });
    expect(screen.getByText(`14 / ${FIELD_LIMITS.pin}`)).toBeInTheDocument();
  });

  it('enforces maxLength and updates live counters in CategoryConfigurator', () => {
    render(
      <CategoryConfigurator
        mode="create"
        existingIds={['about']}
        saving={false}
        onSubmit={vi.fn()}
      />
    );

    const nameInput = screen.getByLabelText(/category name/i);
    expect(nameInput).toHaveAttribute('maxlength', String(FIELD_LIMITS.categoryName));
    expect(screen.getByText(`0 / ${FIELD_LIMITS.categoryName}`)).toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: 'Projects' } });
    expect(screen.getByText(`8 / ${FIELD_LIMITS.categoryName}`)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /project & tech stack/i }));
    const bodyLabelInput = screen.getByLabelText(/description input label/i);
    expect(bodyLabelInput).toHaveAttribute('maxlength', String(FIELD_LIMITS.categoryBodyLabel));
  });

  it('enforces maxLength and live character counters across ItemEditor collections', () => {
    const { rerender } = render(
      <ItemEditor
        collection="links"
        initialItem={null}
        onCancel={vi.fn()}
        onSave={vi.fn()}
      />
    );

    const labelInput = screen.getByLabelText(/^label$/i);
    const urlInput = screen.getByLabelText(/^url$/i);
    expect(labelInput).toHaveAttribute('maxlength', String(FIELD_LIMITS.contactLabel));
    expect(urlInput).toHaveAttribute('maxlength', String(FIELD_LIMITS.contactUrl));

    fireEvent.change(labelInput, { target: { value: 'GitHub' } });
    expect(screen.getByText(`6 / ${FIELD_LIMITS.contactLabel}`)).toBeInTheDocument();

    rerender(
      <ItemEditor
        collection="posts"
        initialItem={null}
        onCancel={vi.fn()}
        onSave={vi.fn()}
      />
    );

    const titleInput = screen.getByLabelText(/^title$/i);
    expect(titleInput).toHaveAttribute('maxlength', String(FIELD_LIMITS.itemTitle));
    expect(screen.getByText(`0 / ${FIELD_LIMITS.postBody}`)).toBeInTheDocument();

    const bodyTextarea = screen.getByPlaceholderText(/write a description or article/i);
    fireEvent.change(bodyTextarea, { target: { value: 'Hello Markdown' } });
    expect(screen.getByText(`14 / ${FIELD_LIMITS.postBody}`)).toBeInTheDocument();
  });

  it('enforces maxLength and counters in AdminDashboard search, section rename, and Profile & About', async () => {
    const bundle = createBlankPortfolioBundle();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/status')) {
        return new Response(
          JSON.stringify({
            pinConfigured: true,
            pinSource: 'file',
            canInteractiveSetup: false,
            setupBlockedReason: null,
            storageMode: 'local',
            storageConfigured: true,
            authenticated: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/admin/bundle')) {
        return new Response(JSON.stringify(bundle), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthStatusProvider>
          <AdminDashboard />
        </AuthStatusProvider>
      </MemoryRouter>
    );

    const searchInput = await screen.findByLabelText(/search in/i);
    expect(searchInput).toHaveAttribute('maxlength', String(FIELD_LIMITS.searchQuery));
    fireEvent.change(searchInput, { target: { value: 'React' } });
    expect(screen.getByText(`5 / ${FIELD_LIMITS.searchQuery}`)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /categories & order/i }));
    const list = await screen.findByTestId('homepage-sections-list');
    const firstSectionInput = list.querySelectorAll('input')[0];
    expect(firstSectionInput).toHaveAttribute('maxlength', String(FIELD_LIMITS.categoryName));

    fireEvent.click(screen.getByRole('button', { name: /profile & about/i }));
    const fullNameInput = await screen.findByLabelText(/full name/i);
    const seoDescInput = screen.getByLabelText(/meta description/i);
    const aboutArea = screen.getByLabelText(/about section markdown/i);
    expect(fullNameInput).toHaveAttribute('maxlength', String(FIELD_LIMITS.authorName));
    expect(seoDescInput).toHaveAttribute('maxlength', String(FIELD_LIMITS.seoDescription));
    expect(aboutArea).toHaveAttribute('maxlength', String(FIELD_LIMITS.aboutBody));
  });

  it('applies safe text wrapping & min-w-0 on extreme unspaced strings across public UI components', () => {
    const unspaced = 'X'.repeat(180);

    const { container } = render(
      <LightboxProvider>
        <div>
          <Author
            name={unspaced}
            headline={unspaced}
            location={unspaced}
            pronouns="they/them"
            avatar="/default-avatar.svg"
          />
          <ul>
            <WorkExperience
              entry={{
                id: 'job-long',
                collection: 'jobs',
                frontmatter: {
                  title: unspaced,
                  company: unspaced,
                  location: unspaced,
                  from: 2024,
                  to: 'Now',
                },
                body: `${unspaced}\n\n| ColA | ColB |\n| --- | --- |\n| ${unspaced} | val |`,
              }}
            />
            <CustomEntry
              layout="project"
              section={{
                id: 'projects',
                label: 'Projects',
                kind: 'custom',
                visible: true,
                layout: 'project',
                fields: [
                  { key: 'meta', label: 'Year', type: 'text', placement: 'left' },
                  { key: 'techStack', label: 'Stack', type: 'tags', placement: 'badge' },
                ],
              }}
              entry={{
                id: 'projects/long',
                collection: 'custom',
                category: 'projects',
                frontmatter: {
                  title: unspaced,
                  meta: '2026',
                  techStack: [unspaced],
                },
                body: '',
              }}
            />
          </ul>
          <SafeMarkdown content={unspaced} />
        </div>
      </LightboxProvider>
    );

    const renderedTitles = screen.getAllByText(unspaced);
    expect(renderedTitles.length).toBeGreaterThanOrEqual(4);
    for (const el of renderedTitles) {
      expect(el.closest('[class*="overflow-wrap:anywhere"]')).not.toBeNull();
    }

    // Markdown table wrapped in horizontal scroll container
    expect(container.querySelector('.overflow-x-auto table')).not.toBeNull();
  });
});
