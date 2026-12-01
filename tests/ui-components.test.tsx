// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBlankPortfolioBundle } from '../shared/defaults';
import App from '../src/App';
import AdminDashboard from '../src/components/admin/AdminDashboard';
import AvatarCropModal from '../src/components/admin/AvatarCropModal';
import CategoryConfigurator from '../src/components/admin/CategoryConfigurator';
import ItemEditor from '../src/components/admin/ItemEditor';
import SwitchTheme from '../src/components/SwitchTheme';
import CustomEntry from '../src/components/ui/CustomEntry';
import { LightboxProvider } from '../src/components/ui/LightboxProvider';
import LinkPopover from '../src/components/ui/LinkPopover';
import SafeMarkdown from '../src/components/ui/SafeMarkdown';
import { AuthStatusProvider } from '../src/hooks/useAuthStatus';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('UI Security & Feature Parity Components', () => {
  it('neutralizes XSS payloads in SafeMarkdown without dangerouslySetInnerHTML (S1)', () => {
    const xssPayload = [
      '# Hello World',
      '<script>window.__xss=1</script>',
      '<img src="x" onerror="window.__xss=2" />',
      '[Click Me](javascript:alert(1))',
      '[Safe Link](https://example.com)',
    ].join('\n\n');

    const { container } = render(<SafeMarkdown content={xssPayload} />);

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img[onerror]')).toBeNull();
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();

    const safeAnchor = container.querySelector('a[href="https://example.com/"]');
    expect(safeAnchor).not.toBeNull();
    expect(safeAnchor?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('filters unsafe links in LinkPopover and opens/closes via Escape (B2 & S3)', () => {
    render(
      <LinkPopover
        links={[
          { label: 'Evil', url: 'javascript:alert(1)' },
          { label: 'Docs', url: 'https://react.dev' },
        ]}
      />
    );

    const trigger = screen.getByRole('button', { name: /show 1 link/i });
    fireEvent.click(trigger);

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.queryByText('Evil')).toBeNull();
    const docsLink = screen.getByRole('menuitem', { name: /docs/i });
    expect(docsLink).toHaveAttribute('href', 'https://react.dev/');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('enforces 2-step progressive disclosure in CategoryConfigurator', () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <CategoryConfigurator
        mode="create"
        existingIds={['about', 'jobs']}
        saving={false}
        onSubmit={onSubmit}
      />
    );

    // Step 2 must NOT be visible before picking a Starter Style Template
    expect(screen.queryByTestId('category-step-2')).toBeNull();
    expect(screen.queryByRole('button', { name: /create category/i })).toBeNull();

    // Selecting Certification & Course template reveals Step 2 with compact icon display
    fireEvent.click(screen.getByRole('button', { name: /certification & course/i }));

    expect(screen.getByTestId('category-step-2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create category/i })).toBeInTheDocument();
    expect(screen.getByText(/live layout preview/i)).toBeInTheDocument();
  });

  it('automatically redirects to Onboarding when STUDIOPIN is missing and displays /admin access tip (Track 3)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/status')) {
        return new Response(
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
        );
      }
      if (url.includes('/api/auth/setup')) {
        return new Response(JSON.stringify({ ok: true, authenticated: true }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/initial portfolio setup/i)).toBeInTheDocument();
    });

    // Must prominently display the /admin access tip
    const tipBox = screen.getByTestId('admin-access-tip');
    expect(tipBox.textContent).toContain('/admin');

    const submitBtn = screen.getByRole('button', { name: /save password & continue/i });
    expect(submitBtn).toBeDisabled();

    // Enter strong matching password
    fireEvent.change(screen.getByLabelText(/new studio pin/i), {
      target: { value: 'StrongStudio2026!' },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'StrongStudio2026!' },
    });

    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/setup complete/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /open admin dashboard/i })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/setup',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('renders Homepage Sections in AdminDashboard with drag-and-drop only (NO up/down arrows and NO Built-in/Custom pills) and includes all Astro default categories', async () => {
    const bundle = createBlankPortfolioBundle();
    expect(bundle.categories.sections.map((s) => s.id)).toEqual([
      'about',
      'projects',
      'side-projects',
      'skills',
      'certifications',
      'awards',
      'edu',
      'organizations',
      'jobs',
      'links',
      'talks',
      'experience',
      'publications',
      'languages',
    ]);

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

    // Wait for Dashboard to load
    await waitFor(() => {
      expect(screen.getByText('Dashboard')).toBeInTheDocument();
    });

    // Switch to Categories & Order tab
    fireEvent.click(screen.getByRole('button', { name: /categories & order/i }));

    const list = await screen.findByTestId('homepage-sections-list');
    // Must NOT contain Up/Down reorder buttons or Built-in / Custom type pills
    expect(list.querySelector('[aria-label="Move up"]')).toBeNull();
    expect(list.querySelector('[aria-label="Move down"]')).toBeNull();
    expect(list.textContent).not.toMatch(/\bBuilt-in\b/i);
    expect(list.textContent).not.toMatch(/\bCustom\b/i);
    // Custom section has Configure + Delete controls
    expect(list.textContent).toContain('Configure');
  });

  it('renders Certification & Courses layout compactly with certificate icon next to title and no bulky thumbnails', () => {
    const { container } = render(
      <LightboxProvider>
        <ul>
          <CustomEntry
            layout="certification"
            entry={{
              id: 'certs/aws-saa',
              collection: 'custom',
              category: 'certs',
              frontmatter: {
                title: 'AWS Solutions Architect',
                issuer: 'Amazon Web Services',
                issueDate: '2026',
                credentialId: 'AWS-12345',
                images: [{ src: '/uploads/cert.png', alt: 'AWS Certificate' }],
              },
              body: '',
            }}
          />
        </ul>
      </LightboxProvider>
    );

    expect(screen.getByText('AWS Solutions Architect')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /view certificate for aws solutions architect/i })).toBeInTheDocument();
    // No bulky thumbnail <img> rendered inline
    expect(container.querySelector('img')).toBeNull();
  });

  it('resets ItemEditor saving state inside finally even after onSave succeeds or throws (B5)', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error('Network failure'));
    render(
      <ItemEditor
        collection="links"
        initialItem={null}
        onCancel={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByPlaceholderText(/github, linkedin/i), {
      target: { value: 'GitHub' },
    });
    fireEvent.change(screen.getByPlaceholderText(/username or email/i), {
      target: { value: 'octocat' },
    });
    fireEvent.change(screen.getByPlaceholderText(/https:\/\/\.\.\. or mailto/i), {
      target: { value: 'https://github.com/octocat' },
    });

    const saveBtn = screen.getByRole('button', { name: /save changes/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Network failure');
    });
    expect(saveBtn).toBeEnabled();
    expect(saveBtn).toHaveTextContent('Save Changes');
  });

  it('keeps SwitchTheme visible on mobile viewports without hidden class (B10)', () => {
    render(<SwitchTheme />);
    const btn = screen.getByRole('button', { name: /switch to (dark|light) theme/i });
    expect(btn.className).not.toContain('hidden');
  });

  it('navigates cleanly to / when clicking "View Portfolio" after Onboarding completion without hijacking to /admin', async () => {
    let configured = false;
    const blankBundle = createBlankPortfolioBundle();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/status')) {
        return new Response(
          JSON.stringify({
            pinConfigured: configured,
            pinSource: configured ? 'file' : 'none',
            canInteractiveSetup: !configured,
            setupBlockedReason: null,
            storageMode: 'local',
            storageConfigured: true,
            authenticated: configured,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/auth/setup')) {
        configured = true;
        return new Response(JSON.stringify({ ok: true, authenticated: true }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/public/portfolio')) {
        return new Response(JSON.stringify(blankBundle), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/initial portfolio setup/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/new studio pin/i), {
      target: { value: 'StrongStudio2026!' },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'StrongStudio2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save password & continue/i }));

    await waitFor(() => {
      expect(screen.getByText(/setup complete/i)).toBeInTheDocument();
    });

    // Click "View Portfolio" -> must land on public HomePage (/), NOT /admin
    fireEvent.click(screen.getByRole('button', { name: /view portfolio/i }));

    await waitFor(() => {
      expect(screen.getByText(/your portfolio is ready\./i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/categories & order/i)).toBeNull();
  });

  it('shows a retryable connection error when /api/auth/status fails on startup', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Backend offline' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Backend offline');
    });
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('preserves CategoryConfigurator inputs when onSubmit returns false on save failure', async () => {
    const onSubmit = vi.fn().mockResolvedValue(false);
    render(
      <CategoryConfigurator
        mode="create"
        existingIds={['about']}
        saving={false}
        onSubmit={onSubmit}
      />
    );

    const nameInput = screen.getByPlaceholderText(/e\.g\. books, projects/i);
    fireEvent.change(nameInput, { target: { value: 'Publications' } });
    fireEvent.click(screen.getByRole('button', { name: /compact list/i }));
    fireEvent.click(screen.getByRole('button', { name: /create category/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
    expect(nameInput).toHaveValue('Publications');
    expect(screen.getByTestId('category-step-2')).toBeInTheDocument();
  });

  it('tracks Homepage Sections drag-and-drop reorder in Draft State, surfaces 409 error on explicit Save, and restores order on Discard', async () => {
    const bundle = createBlankPortfolioBundle();
    let putCalls = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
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
      if (url.includes('/api/admin/bundle') && init?.method === 'PUT') {
        putCalls++;
        return new Response(JSON.stringify({ error: 'Revision conflict' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        });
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

    await waitFor(() => {
      expect(screen.getByText('Dashboard')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /categories & order/i }));
    const list = await screen.findByTestId('homepage-sections-list');
    const items = list.querySelectorAll('li');
    const dataTransfer = { effectAllowed: '', dropEffect: '', setData: vi.fn() };

    const firstBefore = list.querySelectorAll('input')[0].value;
    const secondBefore = list.querySelectorAll('input')[1].value;

    fireEvent.dragStart(items[0], { dataTransfer });
    fireEvent.dragOver(items[1], { dataTransfer });
    fireEvent.drop(items[1], { dataTransfer });

    // Reorder happens immediately in Draft State without auto-saving to server
    expect(putCalls).toBe(0);
    expect(screen.getByText(/unsaved changes/i)).toBeInTheDocument();
    expect(list.querySelectorAll('input')[0].value).toBe(secondBefore);

    // Clicking explicit Save triggers PUT /api/admin/bundle and surfaces 409 error
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Revision conflict');
    });
    expect(putCalls).toBe(1);

    // Clicking Discard cleanly reverts Draft State back to saved order
    fireEvent.click(screen.getByRole('button', { name: /^discard$/i }));
    const inputsAfter = list.querySelectorAll('input');
    expect(inputsAfter[0].value).toBe(firstBefore);
    expect(inputsAfter[1].value).toBe(secondBefore);
  });

  it('clamps LinkPopover horizontally against both right and left viewport edges (B2)', () => {
    const origInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true });
    try {
      const { unmount } = render(
        <LinkPopover links={[{ label: 'Site', url: 'https://example.com' }]} />
      );
      const trigger = screen.getByRole('button', { name: /show 1 link/i });
      const rootSpan = trigger.parentElement!;

      // Near right edge (left: 340 on 375px screen, panelWidth defaults to 220)
      vi.spyOn(rootSpan, 'getBoundingClientRect').mockReturnValue({
        left: 340,
        right: 364,
        top: 100,
        bottom: 124,
        width: 24,
        height: 24,
        x: 340,
        y: 100,
        toJSON: () => ({}),
      });
      fireEvent.click(trigger);
      const panel = screen.getByRole('menu');
      // Expected desiredLeft = 375 - 12 - 220 = 143 => shiftX = 143 - 340 = -197px
      expect(panel.style.left).toBe('-197px');

      // Now simulate resize with trigger near left edge (left: 2) -> clamped to +10px
      vi.spyOn(rootSpan, 'getBoundingClientRect').mockReturnValue({
        left: 2,
        right: 26,
        top: 100,
        bottom: 124,
        width: 24,
        height: 24,
        x: 2,
        y: 100,
        toJSON: () => ({}),
      });
      fireEvent(window, new Event('resize'));
      expect(panel.style.left).toBe('10px');

      unmount();
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: origInnerWidth, configurable: true });
    }
  });

  it('handles decode failure in AvatarCropModal gracefully and revokes object URL on unmount (B3)', async () => {
    const createObjSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-avatar');
    const revokeObjSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const OriginalImage = globalThis.Image;
    class FailingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => {
          this.onerror?.();
        });
      }
    }
    vi.stubGlobal('Image', FailingImage);

    try {
      const file = new File(['corrupt'], 'bad.png', { type: 'image/png' });
      const { unmount } = render(
        <AvatarCropModal file={file} onCancel={vi.fn()} onConfirm={vi.fn()} />
      );

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/failed to decode/i);
      });
      expect(screen.getByRole('button', { name: /apply photo/i })).toBeDisabled();

      unmount();
      expect(createObjSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjSpy).toHaveBeenCalledWith('blob:mock-avatar');
    } finally {
      vi.stubGlobal('Image', OriginalImage);
    }
  });

  it('never blocks public routes on Vercel when STUDIOPIN is unset, while redirecting /admin to simplified /onboarding', async () => {
    const blankBundle = createBlankPortfolioBundle();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/status')) {
        return new Response(
          JSON.stringify({
            pinConfigured: false,
            pinSource: 'none',
            canInteractiveSetup: false,
            setupBlockedReason: 'readonly_filesystem',
            storageMode: 'unconfigured',
            storageConfigured: false,
            authenticated: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/public/portfolio')) {
        return new Response(JSON.stringify(blankBundle), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    // Public route / stays on portfolio and does NOT redirect to /onboarding
    const publicRender = render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText(/your portfolio is ready\./i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/initial portfolio setup/i)).toBeNull();
    publicRender.unmount();

    // /admin redirects to /onboarding with simplified Vercel copy (no SESSION_SECRET or BLOB_READ_WRITE_TOKEN)
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <App />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText(/vercel blob: not connected/i)).toBeInTheDocument();
      expect(screen.getByTestId('vercel-blob-status').className).toContain('red');
      expect(screen.getByText(/connect vercel blob storage to enable onboarding/i)).toBeInTheDocument();
    });
    expect(document.body.textContent).not.toContain('SESSION_SECRET');
    expect(document.body.textContent).not.toContain('BLOB_READ_WRITE_TOKEN');
  });

  it('allows interactive /onboarding on Vercel when Blob Storage is connected without blocking /', async () => {
    const blankBundle = createBlankPortfolioBundle();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/status')) {
        return new Response(
          JSON.stringify({
            pinConfigured: false,
            pinSource: 'none',
            canInteractiveSetup: true,
            setupBlockedReason: null,
            storageMode: 'blob',
            storageConfigured: true,
            authenticated: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/public/portfolio')) {
        return new Response(JSON.stringify(blankBundle), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    // Public route / still stays on portfolio
    const publicRender = render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText(/your portfolio is ready\./i)).toBeInTheDocument();
    });
    publicRender.unmount();

    // /admin redirects to /onboarding with the interactive password setup form
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <App />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText(/vercel blob: connected/i)).toBeInTheDocument();
      expect(screen.getByTestId('vercel-blob-status').className).toContain('emerald');
      expect(screen.getByLabelText(/new studio pin \/ admin password/i)).toBeInTheDocument();
      expect(screen.getByText(/vercel blob storage/i)).toBeInTheDocument();
    });
  });
});
