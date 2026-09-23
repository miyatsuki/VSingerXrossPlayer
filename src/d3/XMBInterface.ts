import * as d3 from 'd3';
import { Category, Song } from '../types';
import { NavigationController, NavigationState } from './NavigationController';
import { categoryWindow } from '../utils/categoryWindow';

export class XMBInterface {
  private container: d3.Selection<HTMLDivElement, unknown, HTMLElement, any>;
  private horizontalContainer: d3.Selection<HTMLDivElement, unknown, HTMLElement, any>;
  private verticalContainer: d3.Selection<HTMLDivElement, unknown, HTMLElement, any>;
  private navigation: NavigationController;
  private categories: Category[] = [];
  private categoryStart = 0;

  private readonly CATEGORY_WIDTH = 160;
  private readonly CATEGORY_GAP = 20;
  private readonly ITEM_HEIGHT = 55;
  private readonly TRANSITION_DURATION = 300;

  constructor(containerId: string, navigation: NavigationController, private onActivate: (song: Song) => void) {
    this.navigation = navigation;

    // Create main container
    this.container = d3.select(`#${containerId}`)
      .append('div')
      .attr('class', 'xmb-container')
      .style('position', 'relative')
      .style('width', '100vw')
      .style('height', '100vh')
      .style('background', '#1d1d1d')
      .style('overflow', 'hidden')
      .style('color', 'white')
      .style('font-family', '"Segoe UI", Tahoma, Geneva, Verdana, sans-serif');

    // Background glow
    this.container.append('div')
      .attr('class', 'background-glow')
      .style('position', 'absolute')
      .style('top', '0')
      .style('left', '0')
      .style('width', '100%')
      .style('height', '100%')
      .style('background', 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.05) 0%, rgba(0,0,0,0) 70%)')
      .style('pointer-events', 'none');

    // Horizontal axis container (categories)
    this.horizontalContainer = this.container.append('div')
      .attr('class', 'horizontal-axis')
      .style('position', 'absolute')
      .style('left', '20%')
      .style('display', 'flex')
      .style('gap', `${this.CATEGORY_GAP}px`)
      .style('transition', `transform ${this.TRANSITION_DURATION}ms cubic-bezier(0.2, 0.8, 0.2, 1)`);

    // Vertical list window with mask
    const verticalWindow = this.container.append('div')
      .attr('class', 'vertical-list-window')
      .style('position', 'absolute')
      .style('top', '0')
      .style('left', '0')
      .style('width', '100%')
      .style('height', '65%')
      .style('pointer-events', 'none')
      .style('-webkit-mask-image', 'linear-gradient(to bottom, transparent 5%, black 15%, black 85%, transparent 100%)')
      .style('mask-image', 'linear-gradient(to bottom, transparent 5%, black 15%, black 85%, transparent 100%)')
      .style('z-index', '5');

    // Vertical axis container (items)
    this.verticalContainer = verticalWindow.append('div')
      .attr('class', 'vertical-axis')
      .style('position', 'absolute')
      .style('left', '20%')
      .style('display', 'flex')
      .style('flex-direction', 'column')
      .style('width', '400px')
      .style('padding-left', '30px')
      .style('pointer-events', 'auto')
      .style('transition', `transform ${this.TRANSITION_DURATION}ms cubic-bezier(0.2, 0.8, 0.2, 1)`);

    // Listen to navigation changes
    this.navigation.addListener(this.handleNavigationChange);
  }

  setCategories(categories: Category[]) {
    this.categories = categories;
    this.render();
  }

  private handleNavigationChange = (state: NavigationState) => {
    if (categoryWindow(this.categories.length, state.cursorX).start !== this.categoryStart) {
      this.renderCategories(state);
    }
    this.updatePositions(state);
    this.updateActiveStates(state);
  };

  private render() {
    const state = this.navigation.getState();
    this.renderCategories(state);
    this.updatePositions(state);
    this.updateActiveStates(state);
  }

  private renderCategories(state: NavigationState) {
    const restoreCategoryFocus = document.activeElement?.classList.contains('category');
    const { start, end } = categoryWindow(this.categories.length, state.cursorX);
    this.categoryStart = start;
    // Data bind categories
    const categories = this.horizontalContainer
      .selectAll<HTMLDivElement, Category>('.category')
      .data(this.categories.slice(start, end), (d) => d.id);

    // Enter
    const categoryEnter = categories.enter()
      .append('div')
      .attr('class', 'category')
      .attr('role', 'button')
      .attr('tabindex', '0')
      .style('min-width', `${this.CATEGORY_WIDTH}px`)
      .style('display', 'flex')
      .style('flex-direction', 'column')
      .style('align-items', 'flex-start')
      .style('cursor', 'pointer')
      .on('click', (_event, category) => this.navigation.select(category.id))
      .on('keydown', (event, category) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          this.navigation.select(category.id);
        }
      });

    // Icon
    categoryEnter.append('div')
      .attr('class', 'category-icon')
      .style('font-size', '20px')
      .style('margin-bottom', '5px')
      .text((d) => d.icon || '');

    // Title
    categoryEnter.append('div')
      .attr('class', 'category-title')
      .style('font-size', '16px')
      .style('color', 'rgba(255,255,255,0.6)')
      .style('transition', 'all 0.2s')
      .text((d) => d.title);

    categoryEnter.append('div')
      .attr('class', 'category-tags')
      .style('font-size', '11px')
      .style('color', '#a9e7e1')
      .style('max-width', `${this.CATEGORY_WIDTH}px`)
      .style('white-space', 'nowrap')
      .style('overflow', 'hidden')
      .style('text-overflow', 'ellipsis')
      .text((d) => [d.type === 'songs' ? d.artist : '', ...(d.tags || [])].filter(Boolean).join(' · '));

    // Active indicator line
    categoryEnter.append('div')
      .attr('class', 'category-indicator')
      .style('width', '80px')
      .style('height', '2px')
      .style('background', 'white')
      .style('margin-top', '10px')
      .style('opacity', '0')
      .style('transition', 'opacity 0.2s');

    // Update
    categories.merge(categoryEnter)
      .select('.category-title')
      .text((d) => d.title);
    categories.merge(categoryEnter)
      .select('.category-tags')
      .text((d) => [d.type === 'songs' ? d.artist : '', ...(d.tags || [])].filter(Boolean).join(' · '));

    // Exit
    categories.exit().remove();
    if (restoreCategoryFocus) {
      this.horizontalContainer.selectAll<HTMLDivElement, Category>('.category')
        .filter(category => category.id === this.categories[state.cursorX]?.id).node()?.focus();
    }
  }

  private renderItems(state: NavigationState) {
    const currentCategory = this.categories[state.cursorX];
    const originalItems = currentCategory?.items || [];

    // Reorder items: item before active at position 0, active at position 1, then loop
    // Like a date picker where selected item is in the middle
    const reorderedItems: any[] = [];
    const len = originalItems.length;

    if (len === 1) {
      // Single item: add empty placeholder at position 0, actual item at position 1
      reorderedItems.push({ id: '__placeholder__', _isPlaceholder: true, _displayIndex: 0 });
      reorderedItems.push({ ...originalItems[0], _displayIndex: 1 });
    } else {
      for (let i = 0; i < len; i++) {
        // Start from one before cursorY, then loop around
        const index = (state.cursorY - 1 + i + len) % len;
        reorderedItems.push({ ...originalItems[index], _displayIndex: i });
      }
    }

    // Clear and re-render all items (force update on navigation)
    this.verticalContainer.selectAll('.xmb-item').remove();

    // Data bind items with reordered list
    const itemElements = this.verticalContainer
      .selectAll<HTMLDivElement, any>('.xmb-item')
      .data(reorderedItems);

    // Enter
    const itemEnter = itemElements.enter()
      .append('div')
      .attr('class', 'xmb-item')
      .attr('role', (d) => d._isPlaceholder ? null : 'button')
      .attr('tabindex', (d) => d._isPlaceholder ? null : '0')
      .style('height', `${this.ITEM_HEIGHT}px`)
      .style('display', 'flex')
      .style('align-items', 'center')
      .style('padding', '0 10px')
      .style('border-radius', '8px')
      .style('transition', 'all 0.2s')
      .style('cursor', 'pointer')
      .on('click', (_event, item) => {
        if (!item._isPlaceholder && currentCategory) this.navigation.select(currentCategory.id, item.id);
      })
      .on('dblclick', (_event, item) => {
        if (!item._isPlaceholder) this.onActivate(item as Song);
      })
      .on('keydown', (event, item) => {
        if (!item._isPlaceholder && currentCategory && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          this.navigation.select(currentCategory.id, item.id);
          if (event.key === 'Enter') this.onActivate(item as Song);
        }
      });

    // Avatar/thumbnail (hide for placeholder, show image if available)
    itemEnter.append('div')
      .attr('class', 'item-avatar')
      .style('width', '24px')
      .style('height', '24px')
      .style('border-radius', '50%')
      .style('background-color', (d) => d._isPlaceholder ? 'transparent' : 'rgba(255,255,255,0.2)')
      .style('background-image', (d) => {
        if (d._isPlaceholder) return 'none';
        if (d.singer_avatar) return `url(${d.singer_avatar})`;
        if (currentCategory?.type === 'singers' && d.thumbnail_url) return `url(${d.thumbnail_url})`;
        return 'none';
      })
      .style('background-size', 'cover')
      .style('background-position', 'center')
      .style('margin-right', '12px')
      .style('flex-shrink', '0');

    // Name (skip for placeholder)
    itemEnter.append('div')
      .attr('class', 'item-name')
      .style('white-space', 'nowrap')
      .style('overflow', 'hidden')
      .style('text-overflow', 'ellipsis')
      .text((d) => d._isPlaceholder ? ''
        : currentCategory?.type === 'singers' ? d.title
          : currentCategory?.type === 'artists' ? `${d.title} · ${(d.singers || []).join(' / ')}`
            : (d.singer_name || d.title));

    // Apply active styling (position 1 is always active - like date picker)
    itemEnter.each(function(d, i) {
      const isActive = i === 1;
      const item = d3.select(this);

      item.style('background', isActive ? 'rgba(255,255,255,0.1)' : 'transparent');
      item.attr('aria-current', isActive ? 'true' : null);

      item.select('.item-name')
        .style('color', isActive ? '#ffffff' : 'rgba(255,255,255,0.9)')
        .style('font-weight', isActive ? 'bold' : 'normal')
        .style('font-size', isActive ? '16px' : '14px');
    });

    // Exit
    itemElements.exit().remove();
  }

  private updatePositions(state: NavigationState) {
    // Update horizontal position (include gap in calculation)
    const offsetX = -(state.cursorX - this.categoryStart) * (this.CATEGORY_WIDTH + this.CATEGORY_GAP);
    this.horizontalContainer
      .style('transform', `translateX(${offsetX}px)`);
  }

  private updateActiveStates(state: NavigationState) {
    const restoreItemFocus = document.activeElement?.classList.contains('xmb-item');
    // Update category active states
    this.horizontalContainer
      .selectAll<HTMLDivElement, Category>('.category')
      .each((d, i, nodes) => {
        const isActive = i + this.categoryStart === state.cursorX;
        const category = d3.select(nodes[i]);

        category.select('.category-title')
          .style('color', isActive ? '#ffffff' : 'rgba(255,255,255,0.6)')
          .style('font-weight', isActive ? 'bold' : 'normal')
          .style('font-size', isActive ? '18px' : '16px');

        category.select('.category-indicator')
          .style('opacity', isActive ? '1' : '0');
        category.attr('aria-current', isActive ? 'true' : null);
      });

    // Re-render items (styling is applied in renderItems)
    this.renderItems(state);
    if (restoreItemFocus) {
      const activeItem = this.verticalContainer.selectAll<HTMLDivElement, unknown>('.xmb-item').nodes()[1];
      activeItem?.focus();
    }
  }

  destroy() {
    this.navigation.removeListener(this.handleNavigationChange);
    this.container.remove();
  }
}
