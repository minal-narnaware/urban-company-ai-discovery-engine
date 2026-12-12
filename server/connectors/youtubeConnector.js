import { BaseConnector } from './baseConnector.js';
import { getConfig } from '../config.js';
import { computeContentHash, validateAndNormalizeRecord } from '../pipeline/normalizer.js';

const DEFAULT_UC_QUERIES = [
  'Urban Company cleaning',
  'Urban Company salon',
  'Urban Company AC service',
  'Urban Company plumbing',
  'Urban Company customer experience',
];

function isRelevantUcVideo(videoSnippet = {}) {
  const hay = `${videoSnippet.title || ''} ${videoSnippet.description || ''}`.toLowerCase();
  return /\burban\s*company\b/.test(hay) || /\burbanclap\b/.test(hay);
}

function isMeaningfulComment(text) {
  const clean = String(text || '').trim();
  if (clean.length < 15) return false;
  if (/^https?:\/\/\S+$/i.test(clean)) return false;
  if (/\b(subscribe to my channel|check my bio|free followers|whatsapp me on)\b/i.test(clean)) return false;
  return true;
}

function parseYouTubeError(rawBody, status) {
  try {
    const parsed = JSON.parse(rawBody);
    const reason = parsed?.error?.errors?.[0]?.reason || '';
    const msg = parsed?.error?.message || `HTTP ${status}`;
    return { reason, message: reason ? `${msg} (${reason})` : msg };
  } catch {
    return { reason: '', message: `HTTP ${status}: ${String(rawBody || '').slice(0, 180)}` };
  }
}

export class YouTubeConnector extends BaseConnector {
  constructor() {
    super({
      id: 'youtube',
      name: 'YouTube Comments',
      category: 'Video & Social',
      accessMode: 'youtube_data_api_v3',
      description:
        'Searches relevant Urban Company service videos and retrieves public comments and top-level replies via YouTube Data API v3.',
    });
  }

  async checkReadiness() {
    const key = getConfig().connectors.youtube.apiKey;
    if (!key) {
      return {
        status: 'requires_configuration',
        missing_credential: 'YOUTUBE_API_KEY',
        message: 'Requires server-side YOUTUBE_API_KEY environment variable (YouTube Data API v3).',
      };
    }
    return {
      status: 'ready',
      message: 'YouTube Data API v3 credential configured on server.',
    };
  }

  async retrieve({ query = '', category = '', maxRecords = 25 } = {}) {
    const timestamp = new Date().toISOString();
    const key = getConfig().connectors.youtube.apiKey;

    if (!key) {
      return {
        status: 'requires_configuration',
        records: [],
        rejected: [],
        count: 0,
        videos_found: 0,
        http_status: null,
        error: 'YOUTUBE_API_KEY is not configured in server environment variables.',
        timestamp,
      };
    }

    const cleanQuery = String(query || '').trim();
    const cleanCategory = String(category || '').trim();
    const searchQueries = cleanQuery
      ? [cleanQuery]
      : cleanCategory
        ? [`Urban Company ${cleanCategory}`]
        : DEFAULT_UC_QUERIES;

    const collected = [];
    const rejected = [];
    const seenIds = new Set();
    const seenHashes = new Set();
    const seenVideos = new Set();
    let videosFound = 0;
    let lastHttpStatus = null;

    try {
      for (const q of searchQueries) {
        const effectiveQuery = q.toLowerCase().includes('urban') ? q : `Urban Company ${q}`;
        const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=8&regionCode=IN&q=${encodeURIComponent(effectiveQuery)}&key=${encodeURIComponent(key)}`;
        const searchRes = await fetch(searchUrl);
        lastHttpStatus = searchRes.status;

        if (!searchRes.ok) {
          const errBody = await searchRes.text();
          const { reason, message } = parseYouTubeError(errBody, searchRes.status);
          const status =
            reason === 'quotaExceeded' || searchRes.status === 429
              ? 'rate_limited'
              : searchRes.status === 400 || searchRes.status === 401 || searchRes.status === 403
                ? 'auth_failed'
                : 'failed';
          return {
            status,
            records: collected,
            rejected,
            count: collected.length,
            videos_found: videosFound,
            http_status: searchRes.status,
            error: `YouTube Data API v3 ${message}`,
            timestamp,
          };
        }

        const searchData = await searchRes.json();
        const videos = (Array.isArray(searchData.items) ? searchData.items : [])
          .filter(v => v?.id?.videoId && !seenVideos.has(v.id.videoId) && isRelevantUcVideo(v.snippet));

        videosFound += videos.length;

        for (const vid of videos) {
          const videoId = vid.id.videoId;
          seenVideos.add(videoId);
          const videoTitle = vid?.snippet?.title || '';

          const commentsUrl = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet,replies&videoId=${encodeURIComponent(videoId)}&maxResults=25&order=relevance&textFormat=plainText&key=${encodeURIComponent(key)}`;
          const cRes = await fetch(commentsUrl);
          if (!cRes.ok) {
            const cErrBody = await cRes.text();
            const { reason } = parseYouTubeError(cErrBody, cRes.status);
            // Skip individual videos with disabled comments, but abort on quotaExceeded
            if (reason === 'quotaExceeded') {
              return {
                status: collected.length > 0 ? 'partial' : 'rate_limited',
                records: collected,
                rejected,
                count: collected.length,
                videos_found: videosFound,
                http_status: cRes.status,
                error: 'YouTube Data API v3 quotaExceeded while fetching comments.',
                timestamp,
              };
            }
            continue;
          }

          const cData = await cRes.json();
          const threads = Array.isArray(cData.items) ? cData.items : [];

          const pushComment = (commentId, snippet, isReply = false) => {
            const text = String(snippet?.textDisplay || '').trim();
            if (!isMeaningfulComment(text)) return;

            const extId = commentId ? `yt_${commentId}` : null;
            const hash = computeContentHash(text);
            if ((extId && seenIds.has(extId)) || seenHashes.has(hash)) return;
            if (extId) seenIds.add(extId);
            seenHashes.add(hash);

            const sourceUrl = `https://www.youtube.com/watch?v=${videoId}&lc=${encodeURIComponent(commentId || '')}`;
            const result = validateAndNormalizeRecord({
              external_id: extId,
              title: videoTitle,
              original_text: text,
              original_source_url: sourceUrl,
              source_platform: 'youtube',
              publication_date: snippet?.publishedAt || 'UNKNOWN',
              collection_date: timestamp,
              author_reference: snippet?.authorDisplayName || null,
              metadata: {
                video_id: videoId,
                video_title: videoTitle,
                is_reply: isReply,
                like_count: snippet?.likeCount || 0,
              },
            });

            if (result.valid) {
              if (cleanCategory && result.record.service_category !== cleanCategory) {
                return;
              }
              collected.push(result.record);
            } else {
              rejected.push({ reason: result.reason, classification: result.classification });
            }
          };

          for (const item of threads) {
            const topSnippet = item?.snippet?.topLevelComment?.snippet;
            const topId = item?.snippet?.topLevelComment?.id || item?.id;
            if (topSnippet) pushComment(topId, topSnippet, false);
            if (collected.length >= maxRecords) break;

            const replies = Array.isArray(item?.replies?.comments) ? item.replies.comments : [];
            for (const rep of replies) {
              pushComment(rep.id, rep.snippet, true);
              if (collected.length >= maxRecords) break;
            }
            if (collected.length >= maxRecords) break;
          }

          if (collected.length >= maxRecords) break;
        }

        if (collected.length >= maxRecords) break;
      }

      return {
        status: collected.length > 0 ? 'success' : 'empty',
        records: collected,
        rejected,
        count: collected.length,
        videos_found: videosFound,
        http_status: lastHttpStatus,
        timestamp,
      };
    } catch (err) {
      return {
        status: 'failed',
        records: [],
        rejected,
        count: 0,
        videos_found: videosFound,
        http_status: lastHttpStatus,
        error: err.message,
        timestamp,
      };
    }
  }
}
