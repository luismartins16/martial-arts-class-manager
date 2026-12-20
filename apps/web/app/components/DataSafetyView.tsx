import { snapshot } from '../lib/store';
import { downloadBackup, snapshotToCsv } from '../lib/backup';
export function DataSafetyView() {
  return (
    <section className="panel">
      <h2>Exportar dados fictícios</h2>
      <p>
        Esta demonstração usa apenas o armazenamento deste navegador. Não introduzas dados pessoais.
        Repor a demo substitui também as alterações locais.
      </p>
      <div className="profile-actions">
        <button
          className="primary-button"
          onClick={() =>
            downloadBackup(JSON.stringify(snapshot(), null, 2), 'demo.json', 'application/json')
          }
        >
          Exportar JSON
        </button>
        <button
          className="secondary-button"
          onClick={() => downloadBackup(snapshotToCsv(snapshot()), 'demo.csv', 'text/csv')}
        >
          Exportar CSV
        </button>
      </div>
    </section>
  );
}
