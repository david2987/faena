'use client';
export function TemaToggle() {
  return (
    <button
      type="button"
      className="btn-secundario btn-chico"
      title="Modo claro / oscuro"
      onClick={() => {
        const oscuro = document.documentElement.classList.toggle('dark');
        localStorage.setItem('tema', oscuro ? 'oscuro' : 'claro');
      }}
    >
      ◐
    </button>
  );
}
