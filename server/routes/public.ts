import { Router } from 'express';
import { isValidItemId } from '../../shared/sanitize.js';
import type { PortfolioBundle } from '../../shared/types.js';
import type { StorageAdapter } from '../storage/types.js';

/**
 * Strips all hidden (`visible: false`) sections and their items so private or
 * hidden content is never exposed by public endpoints (fixes S5).
 */
export function filterPublicBundle(bundle: PortfolioBundle): PortfolioBundle {
  const visibleSections = (bundle.categories.sections || []).filter(
    (section) => section.visible !== false
  );

  const visibleBuiltinIds = new Set(
    visibleSections.filter((s) => s.kind === 'builtin').map((s) => s.id)
  );
  const visibleCustomIds = new Set(
    visibleSections.filter((s) => s.kind === 'custom').map((s) => s.id)
  );

  const filteredItemOrders: Record<string, string[]> = {};
  const rawOrders = bundle.categories.itemOrders || {};
  for (const [key, order] of Object.entries(rawOrders)) {
    if (key === 'posts') {
      filteredItemOrders[key] = order;
    } else if (key.startsWith('custom:')) {
      const catId = key.slice('custom:'.length);
      if (visibleCustomIds.has(catId)) {
        filteredItemOrders[key] = order;
      }
    } else if (visibleBuiltinIds.has(key)) {
      filteredItemOrders[key] = order;
    }
  }

  return {
    revision: bundle.revision,
    site: bundle.site,
    categories: {
      sections: visibleSections,
      itemOrders: filteredItemOrders,
    },
    about: visibleBuiltinIds.has('about')
      ? bundle.about
      : { frontmatter: {}, body: '' },
    items: {
      links: visibleBuiltinIds.has('links') ? bundle.items.links || [] : [],
      talks: visibleBuiltinIds.has('talks') ? bundle.items.talks || [] : [],
      awards: visibleBuiltinIds.has('awards') ? bundle.items.awards || [] : [],
      jobs: visibleBuiltinIds.has('jobs') ? bundle.items.jobs || [] : [],
      edu: visibleBuiltinIds.has('edu') ? bundle.items.edu || [] : [],
      posts: bundle.items.posts || [],
      custom: (bundle.items.custom || []).filter(
        (item) => item.category && visibleCustomIds.has(item.category)
      ),
    },
  };
}

export function createPublicRouter(storage: StorageAdapter): Router {
  const router = Router();

  router.get('/portfolio', async (_req, res, next) => {
    try {
      const bundle = await storage.readBundle();
      res.setHeader('Cache-Control', 'no-store');
      res.json(filterPublicBundle(bundle));
    } catch (err) {
      next(err);
    }
  });

  router.get('/posts/:id', async (req, res, next) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!isValidItemId(id)) {
        res.status(400).json({ error: 'Invalid post identifier.' });
        return;
      }

      const bundle = await storage.readBundle();
      const post = (bundle.items.posts || []).find((p) => p.id === id);
      if (!post) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        site: bundle.site,
        post,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
