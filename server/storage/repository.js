import fs from 'node:fs';
import path from 'node:path';
import { getConfig } from '../config.js';

function ensureDirs(dataDir) {
  const dirs = [
    dataDir,
    path.join(dataDir, 'backups'),
  ];
  for (const d of dirs) {
    if (!fs.existsSync(d)) {
      fs.mkdirSync(d, { recursive: true });
    }
  }
}

function atomicWriteJson(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export class ResearchRepository {
  constructor(customDataDir = null) {
    this.customDataDir = customDataDir;
  }

  getDataDir() {
    const dir = this.customDataDir || getConfig().dataDir;
    ensureDirs(dir);
    return dir;
  }

  getPaths() {
    const dir = this.getDataDir();
    return {
      records: path.join(dir, 'records.json'),
      surveyResponses: path.join(dir, 'survey_responses.json'),
      surveyAnalyses: path.join(dir, 'survey_analyses.json'),
      evidenceLog: path.join(dir, 'evidence_log.json'),
      collectionLogs: path.join(dir, 'collection_logs.json'),
      analyses: path.join(dir, 'analyses.json'),
      rejectedAudit: path.join(dir, 'rejected_audit.json'),
      backupsDir: path.join(dir, 'backups'),
    };
  }

  getAllRecords() {
    const { records } = this.getPaths();
    const data = readJsonSafe(records, []);
    return Array.isArray(data) ? data : [];
  }

  saveAllRecords(list) {
    const { records } = this.getPaths();
    atomicWriteJson(records, list);
  }

  getRecordById(recordId) {
    return this.getAllRecords().find(r => r.record_id === recordId) || null;
  }

  upsertRecords(newRecords) {
    const existing = this.getAllRecords();
    const byId = new Map(existing.map(r => [r.record_id, r]));
    const byHash = new Map(existing.map(r => [r.content_hash, r]));

    let inserted = 0;
    let duplicates = 0;
    const insertedRecords = [];

    for (const rec of newRecords) {
      if (byId.has(rec.record_id) || (rec.content_hash && byHash.has(rec.content_hash))) {
        duplicates++;
        continue;
      }
      byId.set(rec.record_id, rec);
      if (rec.content_hash) byHash.set(rec.content_hash, rec);
      inserted++;
      insertedRecords.push(rec);
    }

    if (inserted > 0) {
      this.createBackupSnapshot('pre_upsert');
      this.saveAllRecords(Array.from(byId.values()));
    }

    return {
      inserted,
      duplicates,
      total: byId.size,
      insertedRecords,
    };
  }

  updateRecord(recordId, updater) {
    const all = this.getAllRecords();
    const idx = all.findIndex(r => r.record_id === recordId);
    if (idx === -1) return null;

    const current = all[idx];
    const next = typeof updater === 'function' ? updater(current) : { ...current, ...updater };
    all[idx] = next;
    this.saveAllRecords(all);
    return next;
  }

  deleteRecord(recordId) {
    const all = this.getAllRecords();
    const filtered = all.filter(r => r.record_id !== recordId);
    if (filtered.length === all.length) return false;
    this.createBackupSnapshot('pre_delete');
    this.saveAllRecords(filtered);
    return true;
  }

  getEvidenceLog() {
    const { evidenceLog } = this.getPaths();
    const data = readJsonSafe(evidenceLog, []);
    return Array.isArray(data) ? data : [];
  }

  saveEvidenceLog(entries) {
    const { evidenceLog } = this.getPaths();
    atomicWriteJson(evidenceLog, entries);
  }

  getCollectionLogs() {
    const { collectionLogs } = this.getPaths();
    const data = readJsonSafe(collectionLogs, []);
    return Array.isArray(data) ? data : [];
  }

  appendCollectionLog(entry) {
    const logs = this.getCollectionLogs();
    logs.unshift({
      log_id: `col_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    });
    const trimmed = logs.slice(0, 250);
    const { collectionLogs } = this.getPaths();
    atomicWriteJson(collectionLogs, trimmed);
    return trimmed[0];
  }

  getRejectedAudit() {
    const { rejectedAudit } = this.getPaths();
    const data = readJsonSafe(rejectedAudit, []);
    return Array.isArray(data) ? data : [];
  }

  appendRejectedAudit(items) {
    if (!items || items.length === 0) return;
    const existing = this.getRejectedAudit();
    const combined = [...items.map(i => ({
      rejected_at: new Date().toISOString(),
      ...i,
    })), ...existing].slice(0, 500);
    const { rejectedAudit } = this.getPaths();
    atomicWriteJson(rejectedAudit, combined);
  }

  getAnalyses() {
    const { analyses } = this.getPaths();
    return readJsonSafe(analyses, null);
  }

  saveAnalyses(analysisPayload) {
    const { analyses } = this.getPaths();
    atomicWriteJson(analyses, {
      ...analysisPayload,
      saved_at: new Date().toISOString(),
    });
  }

  getSurveyResponses() {
    const { surveyResponses } = this.getPaths();
    const data = readJsonSafe(surveyResponses, []);
    return Array.isArray(data) ? data : [];
  }

  saveSurveyResponses(list) {
    const { surveyResponses } = this.getPaths();
    atomicWriteJson(surveyResponses, list);
  }

  upsertSurveyResponses(newItems) {
    const existing = this.getSurveyResponses();
    const byId = new Map(existing.map(r => [r.record_id, r]));
    const byHash = new Map(existing.map(r => [r.content_hash, r]));
    const byExternalKey = new Map(
      existing
        .filter(r => r.external_response_id)
        .map(r => [`${r.survey_name}::${r.external_response_id}`, r])
    );

    let inserted = 0;
    let duplicates = 0;
    const insertedRecords = [];

    for (const item of newItems) {
      const extKey = item.external_response_id ? `${item.survey_name}::${item.external_response_id}` : null;
      if (
        byId.has(item.record_id) ||
        (item.content_hash && byHash.has(item.content_hash)) ||
        (extKey && byExternalKey.has(extKey))
      ) {
        duplicates++;
        continue;
      }
      byId.set(item.record_id, item);
      if (item.content_hash) byHash.set(item.content_hash, item);
      if (extKey) byExternalKey.set(extKey, item);
      inserted++;
      insertedRecords.push(item);
    }

    if (inserted > 0) {
      this.createBackupSnapshot('pre_survey_upsert');
      this.saveSurveyResponses(Array.from(byId.values()));
    }

    return {
      inserted,
      duplicates,
      total: byId.size,
      insertedRecords,
    };
  }

  deleteSurveyResponse(recordId) {
    const all = this.getSurveyResponses();
    const filtered = all.filter(r => r.record_id !== recordId);
    if (filtered.length === all.length) return false;
    this.createBackupSnapshot('pre_survey_delete');
    this.saveSurveyResponses(filtered);
    return true;
  }

  getSurveyAnalyses() {
    const { surveyAnalyses } = this.getPaths();
    return readJsonSafe(surveyAnalyses, null);
  }

  saveSurveyAnalyses(payload) {
    const { surveyAnalyses } = this.getPaths();
    atomicWriteJson(surveyAnalyses, {
      ...payload,
      saved_at: new Date().toISOString(),
    });
  }

  createBackupSnapshot(reason = 'manual') {
    const { backupsDir } = this.getPaths();
    const records = this.getAllRecords();
    const surveyResponses = this.getSurveyResponses();
    const evidenceLog = this.getEvidenceLog();
    if (records.length === 0 && surveyResponses.length === 0 && evidenceLog.length === 0) return null;

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `backup_${stamp}_${reason}.json`;
    const target = path.join(backupsDir, filename);

    atomicWriteJson(target, {
      created_at: new Date().toISOString(),
      reason,
      records,
      survey_responses: surveyResponses,
      survey_analyses: this.getSurveyAnalyses(),
      evidence_log: evidenceLog,
      collection_logs: this.getCollectionLogs(),
      analyses: this.getAnalyses(),
    });

    // Retain most recent 20 backups
    try {
      const files = fs.readdirSync(backupsDir)
        .filter(f => f.startsWith('backup_') && f.endsWith('.json'))
        .sort()
        .reverse();
      for (const old of files.slice(20)) {
        fs.unlinkSync(path.join(backupsDir, old));
      }
    } catch {
      // ignore cleanup error
    }

    return filename;
  }

  listBackups() {
    const { backupsDir } = this.getPaths();
    if (!fs.existsSync(backupsDir)) return [];
    return fs.readdirSync(backupsDir)
      .filter(f => f.startsWith('backup_') && f.endsWith('.json'))
      .sort()
      .reverse()
      .map(f => {
        const stat = fs.statSync(path.join(backupsDir, f));
        return {
          filename: f,
          size_bytes: stat.size,
          modified_at: stat.mtime.toISOString(),
        };
      });
  }

  exportFullBundle() {
    return {
      exported_at: new Date().toISOString(),
      engine: 'urban-company-ai-discovery-engine',
      version: '1.0.0',
      records: this.getAllRecords(),
      survey_responses: this.getSurveyResponses(),
      survey_analyses: this.getSurveyAnalyses(),
      evidence_log: this.getEvidenceLog(),
      collection_logs: this.getCollectionLogs(),
      rejected_audit: this.getRejectedAudit(),
      analyses: this.getAnalyses(),
    };
  }
}

export const repository = new ResearchRepository();
