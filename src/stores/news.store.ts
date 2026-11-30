import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { NewsItem, NewsListResponse, TrendingResponse, CoverageItem, CoverageResponse } from '@/types/api.types';
import apiClient from '@/services/api-client';

export const useNewsStore = defineStore('news', () => {
  const news = ref<NewsItem[]>([]);
  const trending = ref<NewsItem[]>([]);
  const selectedNews = ref<NewsItem | null>(null);
  const coverage = ref<CoverageItem[]>([]);
  const filters = ref<{ source: string; category: string; search: string; date: string }>({ source: '', category: '', search: '', date: '' });
  const loading = ref(false);
  const error = ref<string | null>(null);
  const total = ref(0);
  const page = ref(0);
  const hasMore = ref(true);

  const filteredNews = computed(() => {
    let result = [...news.value];
    if (filters.value.source) {
      result = result.filter((n) => n.source === filters.value.source);
    }
    if (filters.value.search) {
      const q = filters.value.search.toLowerCase();
      result = result.filter(
        (n) => n.title.toLowerCase().includes(q) || n.summary.toLowerCase().includes(q),
      );
    }
    return result.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime() || (b.sourceCount || 0) - (a.sourceCount || 0) || (b.viralScore || 0) - (a.viralScore || 0));
  });

  async function fetchNews(reset = false) {
    loading.value = true;
    error.value = null;
    try {
      const p = reset ? 0 : page.value;
      const { news: items, total: totalCount } = (await apiClient.get('/news', {
        params: {
          limit: 20,
          page: p,
          source: filters.value.source || undefined,
          category: filters.value.category && filters.value.category !== 'generales' ? filters.value.category : undefined,
          date: filters.value.date || undefined,
        },
      })) as unknown as NewsListResponse;
      if (reset) {
        news.value = items;
      } else {
        // Deduplica por id. El backend ya pagina con un orden estable, pero
        // si dos disparos de scroll se cruzan antes de resolver, la misma
        // pagina se anade dos veces y la nota aparece repetida en el feed.
        const vistos = new Set(news.value.map((n) => n.id));
        const nuevos = items.filter((n) => !vistos.has(n.id));
        news.value = [...news.value, ...nuevos];
      }
      total.value = totalCount;
      page.value = p + 1;
      hasMore.value = news.value.length < totalCount;
    } catch (e: any) {
      error.value = e.message || 'Failed to load news';
    } finally {
      loading.value = false;
    }
  }

  async function fetchTrending() {
    try {
      const { trending: items } = (await apiClient.get('/news/trending')) as unknown as TrendingResponse;
      trending.value = items;
    } catch (e: any) {
      console.error(e);
    }
  }

  async function fetchNewsDetail(id: string) {
    loading.value = true;
    coverage.value = [];
    try {
      selectedNews.value = (await apiClient.get(`/news/${id}`)) as NewsItem;
      try {
        const res = (await apiClient.get(`/news/${id}/coverage`)) as CoverageResponse;
        coverage.value = res.coverage || [];
      } catch {
        coverage.value = [];
      }
    } catch (e: any) {
      error.value = e.message;
    } finally {
      loading.value = false;
    }
  }

  async function triggerScraper(source?: string) {
    const params = source ? { sourceName: source } : {};
    return apiClient.post('/scraper/run', params);
  }

  function setFilter(key: string, value: string) {
    if (key === 'date') {
      // Formato esperado: DD-MM-YYYY
      const dateRegex = /^(\d{2})-(\d{2})-(\d{4})$/;
      const match = value.match(dateRegex);
      if (match) {
        // Ya viene en formato correcto, validar que sea una fecha real
        const day = parseInt(match[1], 10);
        const month = parseInt(match[2], 10);
        const year = parseInt(match[3], 10);
        if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 2000) {
          (filters.value as any)[key] = value;
          return;
        }
      }
      // Si no es formato válido, poner vacío y mostrar warning en consola
      console.warn(`Fecha inválida para filter 'date': expected DD-MM-YYYY, got: "${value}"`);
      (filters.value as any)[key] = '';
      return;
    }
    (filters.value as any)[key] = value;
  }

  function clearFilters() {
    filters.value = { source: '', category: '', search: '', date: '' };
  }

  return {
    news,
    trending,
    selectedNews,
    coverage,
    filters,
    loading,
    error,
    total,
    page,
    hasMore,
    filteredNews,
    fetchNews,
    fetchTrending,
    fetchNewsDetail,
    triggerScraper,
    setFilter,
    clearFilters,
  };
});
