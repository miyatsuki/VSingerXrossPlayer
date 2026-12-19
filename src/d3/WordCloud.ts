import * as d3 from 'd3';
import CloudLayout from 'd3-cloud';
import { CommentWord } from '../types';

interface CloudWord {
  text: string;
  size: number;
  x?: number;
  y?: number;
}

export class WordCloud {
  private svg: d3.Selection<SVGGElement, unknown, null, undefined>;
  private width: number;
  private height: number;

  constructor(container: HTMLElement, width: number = 280, height: number = 180) {
    this.width = width;
    this.height = height;

    this.svg = d3.select(container)
      .append('svg')
      .attr('width', width)
      .attr('height', height)
      .append('g')
      .attr('transform', `translate(${width / 2}, ${height / 2})`);
  }

  render(words?: CommentWord[]) {
    if (!words || words.length === 0) {
      return;
    }

    // Clear previous content
    this.svg.selectAll('*').remove();

    // Prepare data for d3-cloud
    const cloudWords = words.map(w => ({
      text: w.word,
      size: this.calculateFontSize(w.importance),
    }));

    // Create word cloud layout
    const layout = new CloudLayout().size([this.width, this.height]).overflow(false);
    const placed: CloudWord[] = [];
    for (const word of cloudWords.sort((a, b) => b.size - a.size)) {
      const sprite = layout.getSprite(word.text, {
        datum: word, font: 'Segoe UI', size: Math.trunc(word.size), rotate: 0, padding: 5
      });
      const result = sprite && layout.place(sprite);
      if (result) placed.push({ ...result.datum, x: result.x, y: result.y });
    }
    this.draw(placed);
  }

  private calculateFontSize(importance: number): number {
    // Map importance (0-100) to font size (12-32)
    const minSize = 12;
    const maxSize = 32;
    return minSize + (Math.max(0, Math.min(100, importance)) / 100) * (maxSize - minSize);
  }

  private draw(words: CloudWord[]) {
    // Color scale based on size
    const colorScale = d3.scaleLinear<string>()
      .domain([12, 32])
      .range(['rgba(255,255,255,0.4)', 'rgba(255,255,255,0.9)']);

    this.svg.selectAll('text')
      .data(words)
      .enter()
      .append('text')
      .style('font-size', d => `${d.size}px`)
      .style('font-family', 'Segoe UI')
      .style('fill', d => colorScale(d.size))
      .attr('text-anchor', 'middle')
      .attr('transform', d => `translate(${d.x || 0}, ${d.y || 0})`)
      .text(d => d.text);
  }

  destroy() {
    this.svg.selectAll('*').remove();
  }
}
