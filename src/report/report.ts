import TaskQueue from './taskQueue'

export interface ReportOptions {
   maxPerMinute?: number // 每分钟最多上报条数，默认 60，<=0 表示不限制
   dedupeWindowMs?: number // 相同事件去重窗口（毫秒），默认 5000
}

// 上报机制
export class report extends TaskQueue {
   host: string = ''
   maxPerMinute: number
   dedupeWindowMs: number
   private windowStart: number = 0
   private windowCount: number = 0
   private recent: { [key: string]: number } = {}
   constructor(host?: string, options?: ReportOptions) {
      super();
      if (host) {
          this.host = host;
      }
      const opts = options || {};
      this.maxPerMinute = opts.maxPerMinute !== undefined ? opts.maxPerMinute : 60;
      this.dedupeWindowMs = opts.dedupeWindowMs !== undefined ? opts.dedupeWindowMs : 5000;
   }
   public send(data: any) {
      if (!this.allowReport(data)) {
         return;
      }
      this.request(() => this.sendData(data))
   }
   // 频率控制：相同事件去重 + 每分钟总量限制
   private allowReport(data: any) {
      const now = Date.now();
      const key = this.fingerprint(data);
      if (key && this.dedupeWindowMs > 0) {
         const last = this.recent[key];
         if (last !== undefined && now - last < this.dedupeWindowMs) {
            return false;
         }
         this.recent[key] = now;
         this.cleanupRecent(now);
      }
      if (now - this.windowStart >= 60000) {
         this.windowStart = now;
         this.windowCount = 0;
      }
      if (this.maxPerMinute > 0 && this.windowCount >= this.maxPerMinute) {
         return false;
      }
      this.windowCount++;
      return true;
   }
   private cleanupRecent(now: number) {
      const keys = Object.keys(this.recent);
      if (keys.length < 500) {
         return;
      }
      keys.forEach((key) => {
         if (now - this.recent[key] >= this.dedupeWindowMs) {
            delete this.recent[key];
         }
      });
   }
   private fingerprint(data: any) {
      if (!data || typeof data !== 'object') {
         return '';
      }
      switch (data.reportType) {
         case 'webError':
            return [data.reportType, data.errorType, data.message, data.filename, data.position, data.path].join('|');
         case 'networkError':
            return [data.reportType, data.pathname, data.method, data.status, data.eventType, data.path].join('|');
         case 'networkStability':
            return [data.reportType, data.pathname, data.method, data.kind, data.path].join('|');
         case 'webStability':
            return [data.reportType, data.kind, data.path, data.selector, data.name].join('|');
         default:
            return JSON.stringify(data);
      }
   }
   //    单个请求方法
   private sendData(data: any) {
      const blob = new Blob([JSON.stringify(data)]);
      window.navigator.sendBeacon(`${this.host}/api/report`, blob);
      // const formData = new FormData();
      // Object.keys(data).forEach((key) => {
      //    let value = data[key];
      //    if (typeof value !== "string") {
      //       // formData只能append string 或 Blob
      //       value = JSON.stringify(value);
      //    }
      //    formData.append(key, value);
      // });
      // window.navigator.sendBeacon(`${this.host}/api/report`, formData);
   }
}
