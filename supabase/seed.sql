-- =====================================================================
-- Jornix · Datos de demostración
-- ---------------------------------------------------------------------
-- Requisitos: migraciones 0001–0009 aplicadas y la empresa creada con
--   npm run bootstrap -- --empresa "..." --email ... --password ...
--
-- Uso: pegar este archivo completo en Supabase → SQL Editor → Run.
--
-- Carga los datos en la empresa más antigua. Para elegir otra, completar
-- v_empresa_nombre más abajo. Si la empresa ya tiene los datos de demo
-- (legajo D001), no hace nada: se puede correr más de una vez sin duplicar.
--
-- Todas las fechas son relativas al momento en que se ejecuta: turnos y
-- fichajes de las últimas 2 semanas, turnos de la próxima semana, faltas,
-- licencias, pedidos, stock, compras, checklists, recorridos, reclamos,
-- prospectos y cotizaciones.
--
-- Los empleados NO tienen usuario de la app de campo: para probarla, en
-- Panel → Personal → (empleado) → "Acceso a la app", asignar celular y PIN.
-- Los clientes tampoco tienen usuario de portal: Panel → Clientes → (cliente).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Helpers temporales (pg_temp: desaparecen al cerrar la sesión)
-- ---------------------------------------------------------------------

-- Pseudoaleatorio determinístico 0..999 a partir de un texto
create or replace function pg_temp.h(p text) returns int
language sql immutable as $$ select (abs(hashtext(p)::bigint) % 1000)::int $$;

create or replace function pg_temp.mat(p_emp uuid, p_codigo text) returns uuid
language sql stable as $$ select id from public.materiales where empresa_id = p_emp and codigo = p_codigo $$;

-- Fichaje con coordenadas cercanas al sitio (o a ~450 m si p_fuera)
create or replace function pg_temp.fichar(p_emp uuid, p_empleado uuid, p_turno uuid, p_sitio uuid,
  p_tipo text, p_hora timestamptz, p_fuera boolean default false) returns void
language plpgsql as $$
declare s record; v_h int := pg_temp.h(p_turno::text || p_tipo); v_lat double precision; v_lng double precision;
begin
  select lat, lng into s from public.sitios where id = p_sitio;
  v_lat := s.lat + ((v_h % 21) - 10) * 0.00002;
  v_lng := s.lng + (((v_h / 21) % 21) - 10) * 0.00002;
  if p_fuera then v_lat := s.lat + 0.004; end if;
  insert into public.fichajes (empresa_id, empleado_id, turno_id, sitio_id, tipo, hora, hora_servidor,
                               lat, lng, precision_m, distancia_m, estado, motivos, created_at)
  values (p_emp, p_empleado, p_turno, p_sitio, p_tipo, p_hora, p_hora, v_lat, v_lng, 6 + v_h % 20,
          round(public.distancia_m(v_lat, v_lng, s.lat, s.lng)::numeric, 1),
          case when p_fuera then 'observado' else 'valido' end,
          case when p_fuera then array['fuera_geocerca'] else '{}'::text[] end, p_hora);
end $$;

create or replace function pg_temp.empleado(p_emp uuid, p_legajo text, p_nombre text, p_apellido text,
  p_puesto text, p_zona uuid, p_modalidad text, p_valor_hora numeric, p_valor_jornal numeric,
  p_sueldo numeric, p_cubrefaltas boolean, p_ingreso date) returns uuid
language plpgsql as $$
declare v_id uuid; v_dni text := (20000000 + pg_temp.h(p_legajo) * 23456)::text;
begin
  insert into public.empleados (empresa_id, legajo, nombre, apellido, dni, cuil, puesto, fecha_ingreso, zona_id,
    telefono, email, modalidad, valor_hora, valor_jornal, sueldo_mensual, es_cubrefaltas)
  values (p_emp, p_legajo, p_nombre, p_apellido, v_dni, '27-' || v_dni || '-4', p_puesto, p_ingreso, p_zona,
    '11 5' || lpad((pg_temp.h(p_nombre) * 7919 % 10000000)::text, 7, '0'),
    lower(translate(p_nombre, 'áéíóúñ', 'aeioun')) || '.' || lower(translate(p_apellido, 'áéíóúñ', 'aeioun')) || '@example.com',
    p_modalidad, p_valor_hora, p_valor_jornal, p_sueldo, p_cubrefaltas)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Carga
-- ---------------------------------------------------------------------
do $$
declare
  v_empresa_nombre text := null;   -- ← opcional: nombre exacto de la empresa destino
  v_emp uuid; v_tz text; v_dir uuid; v_hoy date; v_param uuid;
  z_gen uuid; z_centro uuid; z_norte uuid; z_gba uuid; z_sur uuid;
  c1 uuid; c2 uuid; c3 uuid; c4 uuid;
  s1 uuid; s2 uuid; s3 uuid; s4 uuid; s5 uuid; s6 uuid;
  e01 uuid; e02 uuid; e03 uuid; e04 uuid; e05 uuid; e06 uuid; e07 uuid;
  e08 uuid; e09 uuid; e10 uuid; e11 uuid; e12 uuid; e13 uuid;
  dep_central uuid; dep_panol uuid;
  pl_oficinas uuid; pl_clinica uuid; pl_recorrido uuid;
  p record; d date; v_ini timestamptz; v_fin timestamptz; v_h int; v_t uuid; v_t2 uuid; v_ej uuid;
  v_ent timestamptz; v_sal timestamptz; v_cubierta_pasada boolean := false; v_cubierta_futura boolean := false;
  v_ped uuid; v_entrega uuid; v_oc uuid; v_rec uuid; v_rr uuid; v_pr1 uuid; v_pr2 uuid; v_pr6 uuid;
  it record; n_turnos int; n_fichajes int;
begin
  select id, zona_horaria into v_emp, v_tz from empresas
   where v_empresa_nombre is null or nombre = v_empresa_nombre
   order by created_at limit 1;
  if v_emp is null then
    raise exception 'No hay empresa destino. Corré primero: npm run bootstrap -- --empresa ... --email ... --password ...';
  end if;
  if exists (select 1 from empleados where empresa_id = v_emp and legajo = 'D001') then
    raise notice 'La empresa ya tiene los datos de demostración (legajo D001). No se cargó nada.';
    return;
  end if;
  v_hoy := (now() at time zone v_tz)::date;
  select p2.id into v_dir from perfiles p2 join roles r on r.id = p2.rol_id
   where p2.empresa_id = v_emp and r.clave = 'direccion' order by p2.created_at limit 1;

  -- Empresa: datos de contacto si están vacíos
  update empresas set cuit = coalesce(cuit, '30-70999888-1'), telefono = coalesce(telefono, '11 4000-1234'),
         direccion = coalesce(direccion, 'Av. Corrientes 1500, CABA'), email = coalesce(email, 'contacto@example.com')
   where id = v_emp;

  -- ===================================================================
  -- Zonas y feriados
  -- ===================================================================
  select id into z_gen from zonas where empresa_id = v_emp and nombre = 'General';
  insert into zonas (empresa_id, nombre) values (v_emp, 'CABA Centro')  returning id into z_centro;
  insert into zonas (empresa_id, nombre) values (v_emp, 'CABA Norte')   returning id into z_norte;
  insert into zonas (empresa_id, nombre) values (v_emp, 'CABA Sur')     returning id into z_sur;
  insert into zonas (empresa_id, nombre) values (v_emp, 'GBA Norte')    returning id into z_gba;

  insert into feriados (empresa_id, fecha, nombre) values
    (v_emp, '2026-11-23', 'Día de la Soberanía Nacional'),
    (v_emp, '2026-12-08', 'Inmaculada Concepción de María'),
    (v_emp, '2026-12-25', 'Navidad'),
    (v_emp, '2027-01-01', 'Año Nuevo')
  on conflict (empresa_id, fecha) do nothing;

  -- ===================================================================
  -- Clientes y sitios (todos ficticios; coordenadas en Buenos Aires)
  -- ===================================================================
  insert into clientes (empresa_id, nombre, cuit, contacto, email, telefono, direccion, notas) values
    (v_emp, 'Consorcio Torre Alem 800', '30-71234567-8', 'Pablo Ríos', 'administracion@torrealem.example.com', '11 4312-5500', 'Av. Leandro N. Alem 800, CABA', 'Contrato anual. Facturación mensual por adelantado.')
    returning id into c1;
  insert into clientes (empresa_id, nombre, cuit, contacto, email, telefono, direccion, notas) values
    (v_emp, 'Clínica San Martín', '30-69876543-2', 'Dra. Andrea Luna', 'compras@clinicasanmartin.example.com', '11 4821-9000', 'Av. Santa Fe 3800, CABA', 'Exige protocolo de limpieza hospitalaria y registro de residuos patogénicos.')
    returning id into c2;
  insert into clientes (empresa_id, nombre, cuit, contacto, email, telefono, direccion) values
    (v_emp, 'Colegio Nuevo Horizonte', '30-65432198-7', 'Prof. Ricardo Vega', 'direccion@nuevohorizonte.example.com', '11 4783-2200', 'Av. Cabildo 2200, CABA')
    returning id into c3;
  insert into clientes (empresa_id, nombre, cuit, contacto, email, telefono, direccion) values
    (v_emp, 'Logística Parque Sur S.A.', '30-71112223-4', 'Mariano Quiroga', 'operaciones@parquesur.example.com', '11 4911-7700', 'Av. Caseros 3000, CABA')
    returning id into c4;

  insert into sitios (empresa_id, cliente_id, zona_id, nombre, direccion, lat, lng, radio_m) values
    (v_emp, c1, z_centro, 'Torre Alem — Oficinas', 'Av. Leandro N. Alem 800, CABA', -34.6013, -58.3727, 80) returning id into s1;
  insert into sitios (empresa_id, cliente_id, zona_id, nombre, direccion, lat, lng, radio_m) values
    (v_emp, c2, z_norte, 'Clínica San Martín — Palermo', 'Av. Santa Fe 3800, CABA', -34.5862, -58.4153, 120) returning id into s2;
  insert into sitios (empresa_id, cliente_id, zona_id, nombre, direccion, lat, lng, radio_m) values
    (v_emp, c3, z_norte, 'Colegio Nuevo Horizonte', 'Av. Cabildo 2200, CABA', -34.5605, -58.4570, 100) returning id into s3;
  insert into sitios (empresa_id, cliente_id, zona_id, nombre, direccion, lat, lng, radio_m, poligono) values
    (v_emp, c4, z_sur, 'Centro de distribución Parque Patricios', 'Av. Caseros 3000, CABA', -34.6362, -58.4010, 250,
     '[[-34.6347,-58.4030],[-34.6347,-58.3990],[-34.6377,-58.3990],[-34.6377,-58.4030]]'::jsonb) returning id into s4;
  insert into sitios (empresa_id, cliente_id, zona_id, nombre, direccion, lat, lng, radio_m) values
    (v_emp, c2, z_gba, 'Clínica San Martín — Consultorios San Isidro', 'Av. Centenario 500, San Isidro', -34.4735, -58.5145, 100) returning id into s5;
  insert into sitios (empresa_id, cliente_id, zona_id, nombre, direccion, lat, lng, radio_m) values
    (v_emp, c1, z_centro, 'Torre Alem — Anexo Madero', 'Juana Manso 1100, CABA', -34.6122, -58.3628, 100) returning id into s6;

  -- ===================================================================
  -- Personal
  -- ===================================================================
  e01 := pg_temp.empleado(v_emp, 'D001', 'Lucía',    'Fernández', 'Operaria de limpieza',   z_centro, 'hora',    5000, 0,     0,       false, v_hoy - 900);
  e02 := pg_temp.empleado(v_emp, 'D002', 'Martín',   'Acosta',    'Operario de limpieza',   z_centro, 'hora',    4800, 0,     0,       false, v_hoy - 400);
  e03 := pg_temp.empleado(v_emp, 'D003', 'Carla',    'Benítez',   'Operaria de limpieza',   z_centro, 'hora',    4800, 0,     0,       false, v_hoy - 250);
  e04 := pg_temp.empleado(v_emp, 'D004', 'Jorge',    'Romero',    'Operario hospitalario',  z_norte,  'hora',    5500, 0,     0,       false, v_hoy - 1500);
  e05 := pg_temp.empleado(v_emp, 'D005', 'Rocío',    'Medina',    'Operaria hospitalaria',  z_norte,  'hora',    5500, 0,     0,       false, v_hoy - 700);
  e06 := pg_temp.empleado(v_emp, 'D006', 'Nahuel',   'Castro',    'Operario nocturno',      z_norte,  'hora',    5500, 0,     0,       false, v_hoy - 320);
  e07 := pg_temp.empleado(v_emp, 'D007', 'Valeria',  'Sosa',      'Operaria de limpieza',   z_norte,  'hora',    4800, 0,     0,       false, v_hoy - 180);
  e08 := pg_temp.empleado(v_emp, 'D008', 'Diego',    'Herrera',   'Operario de depósito',   z_sur,    'jornal',  0,    42000, 0,       false, v_hoy - 600);
  e09 := pg_temp.empleado(v_emp, 'D009', 'Paula',    'Giménez',   'Operaria de limpieza',   z_gba,    'hora',    4800, 0,     0,       false, v_hoy - 90);
  e10 := pg_temp.empleado(v_emp, 'D010', 'Sergio',   'Molina',    'Supervisor de zona',     z_centro, 'mensual', 0,    0,     1450000, false, v_hoy - 2000);
  e11 := pg_temp.empleado(v_emp, 'D011', 'Gabriela', 'Ruiz',      'Cubrefaltas',            z_gen,    'hora',    5200, 0,     0,       true,  v_hoy - 500);
  e12 := pg_temp.empleado(v_emp, 'D012', 'Ramiro',   'Ortiz',     'Cubrefaltas',            z_gen,    'hora',    5200, 0,     0,       true,  v_hoy - 150);
  e13 := pg_temp.empleado(v_emp, 'D013', 'Marta',    'Gómez',     'Encargada de sitio',     z_norte,  'mensual', 0,    0,     1180000, false, v_hoy - 2500);

  insert into empleado_sitios (empleado_id, sitio_id, empresa_id) values
    (e01, s1, v_emp), (e01, s6, v_emp), (e02, s1, v_emp), (e03, s6, v_emp), (e03, s1, v_emp),
    (e04, s2, v_emp), (e05, s2, v_emp), (e05, s5, v_emp), (e06, s2, v_emp), (e07, s3, v_emp),
    (e08, s4, v_emp), (e09, s5, v_emp), (e10, s1, v_emp), (e10, s6, v_emp), (e10, s2, v_emp),
    (e11, s1, v_emp), (e11, s2, v_emp), (e11, s3, v_emp), (e11, s6, v_emp),
    (e12, s2, v_emp), (e12, s4, v_emp), (e12, s5, v_emp), (e13, s2, v_emp);

  insert into empleado_documentos (empresa_id, empleado_id, tipo, descripcion, vence_el) values
    (v_emp, e01, 'Apto médico',        'Examen periódico anual',                v_hoy + 7),
    (v_emp, e04, 'ART',                'Constancia de cobertura',               v_hoy + 30),
    (v_emp, e06, 'Curso',              'Manipulación de residuos patogénicos', v_hoy - 3),
    (v_emp, e08, 'Carnet',             'Autoelevador',                          v_hoy + 200),
    (v_emp, e13, 'Apto médico',        'Examen periódico anual',                v_hoy + 120);

  -- ===================================================================
  -- Checklists (antes de los turnos: se ejecutan en turnos pasados)
  -- ===================================================================
  insert into checklist_plantillas (empresa_id, sitio_id, nombre, tipo) values
    (v_emp, null, 'Limpieza diaria de oficinas', 'checklist') returning id into pl_oficinas;
  insert into checklist_tareas (empresa_id, plantilla_id, area, descripcion, requiere_foto, orden) values
    (v_emp, pl_oficinas, 'Recepción', 'Barrer y trapear piso', false, 1),
    (v_emp, pl_oficinas, 'Recepción', 'Limpiar mostrador y vidrios', false, 2),
    (v_emp, pl_oficinas, 'Baños',     'Limpiar y desinfectar sanitarios', false, 3),
    (v_emp, pl_oficinas, 'Baños',     'Reponer papel, jabón y toallas', false, 4),
    (v_emp, pl_oficinas, 'Oficinas',  'Vaciar cestos', false, 5),
    (v_emp, pl_oficinas, 'Oficinas',  'Repasar escritorios', false, 6),
    (v_emp, pl_oficinas, 'Office',    'Lavar vajilla y limpiar mesada', false, 7);

  insert into checklist_plantillas (empresa_id, sitio_id, nombre, tipo) values
    (v_emp, s2, 'Quirófanos y áreas críticas', 'checklist') returning id into pl_clinica;
  insert into checklist_tareas (empresa_id, plantilla_id, area, descripcion, requiere_foto, orden) values
    (v_emp, pl_clinica, 'Quirófano 1', 'Desinfección terminal de superficies', true, 1),
    (v_emp, pl_clinica, 'Quirófano 1', 'Limpieza de lámpara cialítica', false, 2),
    (v_emp, pl_clinica, 'Quirófano 2', 'Desinfección terminal de superficies', true, 3),
    (v_emp, pl_clinica, 'Residuos',    'Retiro de residuos patogénicos', true, 4),
    (v_emp, pl_clinica, 'Residuos',    'Registro en planilla de retiro', false, 5);

  insert into checklist_plantillas (empresa_id, sitio_id, nombre, tipo) values
    (v_emp, null, 'Recorrido de calidad mensual', 'recorrido') returning id into pl_recorrido;
  insert into checklist_tareas (empresa_id, plantilla_id, area, descripcion, requiere_foto, orden) values
    (v_emp, pl_recorrido, 'Hall',      'Pisos limpios y sin marcas', false, 1),
    (v_emp, pl_recorrido, 'Hall',      'Vidrios sin marcas', false, 2),
    (v_emp, pl_recorrido, 'Baños',     'Sanitarios desinfectados', false, 3),
    (v_emp, pl_recorrido, 'Baños',     'Insumos repuestos (papel, jabón, toallas)', false, 4),
    (v_emp, pl_recorrido, 'Oficinas',  'Escritorios y superficies sin polvo', false, 5),
    (v_emp, pl_recorrido, 'Oficinas',  'Cestos vaciados', false, 6),
    (v_emp, pl_recorrido, 'Office',    'Mesada y anafe limpios', false, 7),
    (v_emp, pl_recorrido, 'Depósito',  'Carro ordenado y químicos rotulados', false, 8),
    (v_emp, pl_recorrido, 'Personal',  'Uniforme y credencial', false, 9),
    (v_emp, pl_recorrido, 'Personal',  'Uso correcto de EPP', false, 10);

  -- ===================================================================
  -- Licencias (la aprobada pasa los turnos de esos días a "licencia")
  -- ===================================================================
  insert into licencias (empresa_id, empleado_id, tipo, desde, hasta, paga, observaciones, estado, resuelta_por, resuelta_en, created_at) values
    (v_emp, e05, 'vacaciones', v_hoy + 2, v_hoy + 6, true, 'Vacaciones acordadas en octubre', 'aprobada', v_dir, now() - interval '5 days', now() - interval '8 days');
  insert into licencias (empresa_id, empleado_id, tipo, desde, hasta, paga, observaciones, estado, created_at) values
    (v_emp, e08, 'estudio', v_hoy + 5, v_hoy + 5, true, 'Examen final de la tecnicatura', 'pendiente', now() - interval '1 day');
  insert into licencias (empresa_id, empleado_id, tipo, desde, hasta, paga, observaciones, estado, resuelta_por, resuelta_en, motivo_rechazo, created_at) values
    (v_emp, e02, 'otra', v_hoy - 4, v_hoy - 4, false, 'Trámite personal', 'rechazada', v_dir, now() - interval '6 days',
     'Pedido con menos de 48 h de anticipación; reprogramar.', now() - interval '7 days');

  -- ===================================================================
  -- Turnos y fichajes: 14 días hacia atrás y 7 hacia adelante
  --   dias = 5 → lunes a viernes; 6 → lunes a sábado
  -- ===================================================================
  for p in
    select * from (values
      (e01, s1, time '06:00', 8, 30, 5),
      (e02, s1, time '14:00', 8, 30, 5),
      (e03, s6, time '07:00', 8, 30, 5),
      (e04, s2, time '06:00', 8, 30, 6),
      (e05, s2, time '14:00', 8, 30, 6),
      (e06, s2, time '22:00', 8, 30, 5),   -- nocturno: cruza la medianoche
      (e07, s3, time '07:00', 8, 30, 5),
      (e08, s4, time '08:00', 9, 60, 5),
      (e09, s5, time '08:00', 8, 30, 5),
      (e13, s2, time '08:00', 8, 60, 5)
    ) as x(emp, sitio, hora_ini, horas, pausa, dias)
  loop
    for d in select g::date from generate_series(v_hoy - 14, v_hoy + 7, interval '1 day') g loop
      continue when extract(isodow from d) > p.dias;
      v_ini := (d + p.hora_ini) at time zone v_tz;
      v_fin := v_ini + make_interval(hours => p.horas);
      v_h := pg_temp.h(p.emp::text || d::text);

      if p.emp = e09 and d = v_hoy and v_ini + interval '5 minutes' < now() then
        -- Falta de hoy, abierta: aparece en Ausencias, Dirección y Cobertura
        insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado)
        values (v_emp, p.sitio, p.emp, v_ini, v_fin, p.pausa, 'ausente') returning id into v_t;
        insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, estado, detectada_en, vence_en)
        values (v_emp, v_t, p.sitio, p.emp, 'sin_entrada', 'abierta', v_ini + interval '5 minutes', v_ini + interval '60 minutes');
        perform notificar(v_emp, 'cobertura.asignar', 'falta', 'Falta sin cubrir · Clínica San Martín — Consultorios San Isidro',
          'Paula Giménez no registró entrada', '/panel/ausencias');

      elsif v_fin < now() then
        if v_h < 40 and d < v_hoy - 1 and p.emp <> e13 then
          -- Ausencia pasada (~4 %)
          insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado)
          values (v_emp, p.sitio, p.emp, v_ini, v_fin, p.pausa, 'ausente') returning id into v_t;
          if v_h < 15 then
            insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, estado, justificada, detectada_en, vence_en, resuelta_por, resuelta_en)
            values (v_emp, v_t, p.sitio, p.emp, 'sin_entrada', 'justificada', true, v_ini + interval '5 minutes', v_ini + interval '60 minutes', v_dir, v_ini + interval '3 hours');
          elsif not v_cubierta_pasada then
            -- Cubierta por la cubrefaltas, que fichó normalmente
            insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado, es_cobertura, turno_original_id, notas)
            values (v_emp, p.sitio, e11, v_ini + interval '50 minutes', v_fin, p.pausa, 'completado', true, v_t, 'Cobertura de falta')
            returning id into v_t2;
            perform pg_temp.fichar(v_emp, e11, v_t2, p.sitio, 'entrada', v_ini + interval '48 minutes');
            perform pg_temp.fichar(v_emp, e11, v_t2, p.sitio, 'salida', v_fin + interval '2 minutes');
            insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, estado, detectada_en, vence_en,
                                cubrefaltas_id, turno_cobertura_id, resuelta_por, resuelta_en)
            values (v_emp, v_t, p.sitio, p.emp, 'sin_entrada', 'cubierta', v_ini + interval '5 minutes', v_ini + interval '60 minutes',
                    e11, v_t2, v_dir, v_ini + interval '20 minutes');
            v_cubierta_pasada := true;
          else
            insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, estado, detectada_en, vence_en)
            values (v_emp, v_t, p.sitio, p.emp, 'sin_entrada', 'sin_cubrir', v_ini + interval '5 minutes', v_ini + interval '60 minutes');
          end if;
        else
          -- Jornada completa
          insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado)
          values (v_emp, p.sitio, p.emp, v_ini, v_fin, p.pausa, 'completado') returning id into v_t;
          v_ent := v_ini + make_interval(mins => case when v_h >= 920 then 10 + v_h % 15 else (v_h % 9) - 6 end);
          v_sal := v_fin + make_interval(mins => case when v_h between 850 and 919 then 45 + v_h % 60 else (v_h % 7) - 2 end);
          perform pg_temp.fichar(v_emp, p.emp, v_t, p.sitio, 'entrada', v_ent, v_h % 37 = 0);
          if v_h % 3 = 0 then
            perform pg_temp.fichar(v_emp, p.emp, v_t, p.sitio, 'pausa_inicio', v_ini + interval '4 hours');
            perform pg_temp.fichar(v_emp, p.emp, v_t, p.sitio, 'pausa_fin', v_ini + interval '4 hours' + make_interval(mins => p.pausa + v_h % 6));
          end if;
          perform pg_temp.fichar(v_emp, p.emp, v_t, p.sitio, 'salida', v_sal);

          -- Checklist de oficinas completado en la mitad de las jornadas de Torre Alem
          if p.sitio in (s1, s6) and v_h % 2 = 0 then
            insert into checklist_ejecuciones (empresa_id, plantilla_id, sitio_id, empleado_id, turno_id, completada_en, created_at)
            values (v_emp, pl_oficinas, p.sitio, p.emp, v_t, v_sal - interval '20 minutes', v_sal - interval '20 minutes')
            returning id into v_ej;
            insert into checklist_respuestas (empresa_id, ejecucion_id, tarea_id, hecho, observacion)
            select v_emp, v_ej, t.id, true,
                   case when t.orden = 4 and v_h % 4 = 0 then 'Faltaba jabón, se repuso del pañol' end
              from checklist_tareas t where t.plantilla_id = pl_oficinas;
          end if;
        end if;

      elsif v_ini <= now() then
        -- En curso ahora
        insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado)
        values (v_emp, p.sitio, p.emp, v_ini, v_fin, p.pausa, 'en_curso') returning id into v_t;
        v_ent := least(now() - interval '1 minute', v_ini + make_interval(mins => (v_h % 9) - 6));
        perform pg_temp.fichar(v_emp, p.emp, v_t, p.sitio, 'entrada', v_ent);

      elsif p.emp = e05 and d between v_hoy + 2 and v_hoy + 6 then
        -- Turnos cubiertos por la licencia aprobada
        insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado)
        values (v_emp, p.sitio, p.emp, v_ini, v_fin, p.pausa, 'licencia') returning id into v_t;
        if not v_cubierta_futura then
          insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado, es_cobertura, turno_original_id, notas)
          values (v_emp, p.sitio, e12, v_ini, v_fin, p.pausa, 'planificado', true, v_t, 'Cobertura por vacaciones')
          returning id into v_t2;
          insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, estado, justificada, vence_en,
                              cubrefaltas_id, turno_cobertura_id, resuelta_por, resuelta_en)
          values (v_emp, v_t, p.sitio, p.emp, 'licencia', 'cubierta', true, v_ini, e12, v_t2, v_dir, now() - interval '4 days');
          v_cubierta_futura := true;
        else
          insert into faltas (empresa_id, turno_id, sitio_id, empleado_id, motivo, estado, justificada, vence_en)
          values (v_emp, v_t, p.sitio, p.emp, 'licencia', 'abierta', true, v_ini);
        end if;

      else
        insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado)
        values (v_emp, p.sitio, p.emp, v_ini, v_fin, p.pausa, 'planificado');
      end if;
    end loop;
  end loop;

  -- Turno vacante (sin asignar) para mañana
  insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado, notas)
  values (v_emp, s6, null, ((v_hoy + 1) + time '15:00') at time zone v_tz, ((v_hoy + 1) + time '23:00') at time zone v_tz,
          30, 'planificado', 'Refuerzo por evento corporativo del cliente');

  -- Un fichaje corregido desde el panel (el original queda; la corrección es un registro nuevo)
  select f.* into it from fichajes f
   where f.empresa_id = v_emp and f.tipo = 'salida' and f.empleado_id = e02 and f.estado = 'valido'
   order by f.hora limit 1;
  if found then
    insert into fichajes (empresa_id, empleado_id, turno_id, sitio_id, tipo, hora, hora_servidor, estado, motivos,
                          corrige_id, motivo_correccion, autor_id, created_at)
    values (v_emp, it.empleado_id, it.turno_id, it.sitio_id, 'salida', it.hora + interval '35 minutes', it.hora + interval '1 day',
            'valido', array['correccion'], it.id, 'Se quedó a cubrir el cierre del hall; lo confirmó el encargado', v_dir,
            it.hora + interval '1 day');
  end if;

  insert into novedades (empresa_id, sitio_id, empleado_id, autor_id, texto, created_at) values
    (v_emp, s2, e04, null, 'Se rompió una rueda del carro de limpieza del 3er piso; queda trabado.', now() - interval '2 days'),
    (v_emp, s1, e01, null, 'El ascensor de servicio estuvo fuera de servicio toda la mañana; los insumos se subieron por escalera.', now() - interval '1 day'),
    (v_emp, s4, e08, null, 'Derrame de aceite en el muelle 2, se contuvo con absorbente. No queda desengrasante.', now() - interval '3 hours');

  -- ===================================================================
  -- Materiales, depósitos y stock
  -- ===================================================================
  insert into materiales (empresa_id, codigo, nombre, categoria, tipo, unidad, costo_unitario, stock_minimo) values
    (v_emp, 'LIM-001', 'Detergente concentrado 5 L',           'Químicos',   'material',    'bidón',   8500,   10),
    (v_emp, 'LIM-002', 'Lavandina 5 L',                        'Químicos',   'material',    'bidón',   4200,   15),
    (v_emp, 'LIM-003', 'Desengrasante industrial 5 L',         'Químicos',   'material',    'bidón',   9800,   6),
    (v_emp, 'LIM-004', 'Limpiavidrios 500 ml',                 'Químicos',   'material',    'u',       2100,   12),
    (v_emp, 'LIM-005', 'Desinfectante hospitalario 5 L',       'Químicos',   'material',    'bidón',   21000,  8),
    (v_emp, 'PAP-001', 'Papel higiénico 300 m (bulto x 8)',    'Papelería',  'material',    'bulto',   14500,  20),
    (v_emp, 'PAP-002', 'Toalla intercalada (caja x 2500)',     'Papelería',  'material',    'caja',    16800,  15),
    (v_emp, 'BOL-001', 'Bolsas de residuos 60x90 (x 100)',     'Residuos',   'material',    'paquete', 6200,   20),
    (v_emp, 'BOL-002', 'Bolsas rojas patogénicas (x 100)',     'Residuos',   'material',    'paquete', 9400,   10),
    (v_emp, 'ACC-001', 'Trapo de piso',                        'Accesorios', 'material',    'u',       1600,   30),
    (v_emp, 'ACC-002', 'Paño de microfibra',                   'Accesorios', 'material',    'u',       1900,   40),
    (v_emp, 'ACC-003', 'Mopa de algodón',                      'Accesorios', 'material',    'u',       7200,   6),
    (v_emp, 'EPP-001', 'Guantes de nitrilo (caja x 100)',      'EPP',        'epp',         'caja',    9800,   10),
    (v_emp, 'EPP-002', 'Barbijo N95',                          'EPP',        'epp',         'u',       1500,   50),
    (v_emp, 'EPP-003', 'Calzado de seguridad',                 'EPP',        'epp',         'par',     52000,  3),
    (v_emp, 'HER-001', 'Lustradora industrial',                'Equipos',    'herramienta', 'u',       980000, 0),
    (v_emp, 'HER-002', 'Carro de limpieza con prensa',         'Equipos',    'herramienta', 'u',       165000, 1);

  select id into dep_central from depositos where empresa_id = v_emp and tipo = 'central' order by created_at limit 1;
  if dep_central is null then
    insert into depositos (empresa_id, nombre, tipo) values (v_emp, 'Depósito central', 'central') returning id into dep_central;
  end if;
  insert into depositos (empresa_id, nombre, tipo, sitio_id) values (v_emp, 'Pañol Clínica Palermo', 'panol', s2) returning id into dep_panol;

  -- Inventario inicial (ajuste). Lavandina y barbijos quedan bajo el mínimo a propósito.
  for it in select * from (values
      ('LIM-001', 40), ('LIM-002', 12), ('LIM-003', 18), ('LIM-004', 30), ('LIM-005', 5),
      ('PAP-001', 60), ('PAP-002', 35), ('BOL-001', 50), ('BOL-002', 14), ('ACC-001', 80),
      ('ACC-002', 120), ('ACC-003', 10), ('EPP-001', 25), ('EPP-002', 40), ('EPP-003', 6),
      ('HER-001', 2), ('HER-002', 4)) as x(codigo, cant)
  loop
    insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario,
                                   referencia_tipo, observacion, autor_id, created_at)
    select v_emp, 'ajuste', m.id, dep_central, it.cant, m.costo_unitario, 'manual', 'Inventario inicial', v_dir, now() - interval '20 days'
      from materiales m where m.empresa_id = v_emp and m.codigo = it.codigo;
  end loop;

  -- Transferencia al pañol de la clínica
  for it in select * from (values ('LIM-002', 4), ('BOL-002', 4), ('EPP-001', 5), ('ACC-002', 20), ('HER-002', 1)) as x(codigo, cant) loop
    insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, deposito_destino_id, cantidad,
                                   referencia_tipo, observacion, autor_id, created_at)
    values (v_emp, 'transferencia', pg_temp.mat(v_emp, it.codigo), dep_central, dep_panol, it.cant,
            'manual', 'Reposición semanal del pañol', v_dir, now() - interval '15 days');
  end loop;

  -- Consumo contratado por sitio (para "contratado vs. entregado")
  insert into sitio_contratado (empresa_id, sitio_id, material_id, cantidad_mensual)
  select v_emp, x.sitio, pg_temp.mat(v_emp, x.codigo), x.cant from (values
    (s2, 'LIM-005', 8), (s2, 'BOL-002', 12), (s2, 'EPP-001', 6), (s2, 'PAP-002', 10),
    (s1, 'PAP-001', 12), (s1, 'ACC-002', 20), (s1, 'LIM-004', 10), (s1, 'LIM-001', 4)) as x(sitio, codigo, cant);

  -- ===================================================================
  -- Compras
  -- ===================================================================
  insert into proveedores (empresa_id, nombre, cuit, contacto, email, telefono) values
    (v_emp, 'Química Industrial del Plata', '30-70555111-9', 'Gustavo Peralta', 'ventas@quimicadelplata.example.com', '11 4302-1100'),
    (v_emp, 'Papelera Sur',                 '30-70666222-5', 'Lorena Vidal',    'pedidos@papelerasur.example.com',    '11 4205-8800'),
    (v_emp, 'EPP Seguridad Total',          '30-70777333-1', 'Iván Correa',     'comercial@epptotal.example.com',     '11 4760-3300');

  -- OC 1: recibida completa, con su recepción e ingreso al stock
  insert into ordenes_compra (empresa_id, proveedor_id, deposito_id, fecha, estado, observaciones, creado_por, created_at)
  select v_emp, id, dep_central, v_hoy - 19, 'emitida', 'Reposición mensual de químicos', v_dir, now() - interval '19 days'
    from proveedores where empresa_id = v_emp and nombre = 'Química Industrial del Plata'
  returning id into v_oc;
  insert into orden_compra_items (empresa_id, orden_id, material_id, cantidad, costo_unitario, cantidad_recibida) values
    (v_emp, v_oc, pg_temp.mat(v_emp, 'LIM-001'), 20, 8200, 20),
    (v_emp, v_oc, pg_temp.mat(v_emp, 'LIM-003'), 10, 9600, 10),
    (v_emp, v_oc, pg_temp.mat(v_emp, 'LIM-005'), 10, 20500, 10);
  insert into recepciones (empresa_id, orden_id, factura_numero, factura_fecha, items, recibido_por, created_at)
  select v_emp, v_oc, '0003-00012876', v_hoy - 17,
         jsonb_agg(jsonb_build_object('id', oi.id, 'cantidad', oi.cantidad, 'costo_unitario', oi.costo_unitario)), v_dir, now() - interval '17 days'
    from orden_compra_items oi where oi.orden_id = v_oc
  returning id into v_rec;
  insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario,
                                 referencia_tipo, referencia_id, autor_id, created_at)
  select v_emp, 'ingreso', oi.material_id, dep_central, oi.cantidad, oi.costo_unitario, 'recepcion', v_rec, v_dir, now() - interval '17 days'
    from orden_compra_items oi where oi.orden_id = v_oc;
  update ordenes_compra set estado = 'recibida' where id = v_oc;

  -- OC 2: emitida, pendiente de recepción
  insert into ordenes_compra (empresa_id, proveedor_id, deposito_id, fecha, estado, observaciones, creado_por, created_at)
  select v_emp, id, dep_central, v_hoy - 2, 'emitida', 'Entrega en horario de 8 a 12', v_dir, now() - interval '2 days'
    from proveedores where empresa_id = v_emp and nombre = 'Papelera Sur'
  returning id into v_oc;
  insert into orden_compra_items (empresa_id, orden_id, material_id, cantidad, costo_unitario) values
    (v_emp, v_oc, pg_temp.mat(v_emp, 'PAP-001'), 40, 14200),
    (v_emp, v_oc, pg_temp.mat(v_emp, 'PAP-002'), 20, 16500);

  -- OC 3: borrador
  insert into ordenes_compra (empresa_id, proveedor_id, deposito_id, fecha, estado, observaciones, creado_por)
  select v_emp, id, dep_central, v_hoy, 'borrador', 'Barbijos bajo el mínimo', v_dir
    from proveedores where empresa_id = v_emp and nombre = 'EPP Seguridad Total'
  returning id into v_oc;
  insert into orden_compra_items (empresa_id, orden_id, material_id, cantidad, costo_unitario) values
    (v_emp, v_oc, pg_temp.mat(v_emp, 'EPP-002'), 200, 1450),
    (v_emp, v_oc, pg_temp.mat(v_emp, 'EPP-001'), 20, 9600);

  -- ===================================================================
  -- Pedidos de materiales (en orden cronológico para la numeración)
  -- ===================================================================
  -- #1 rechazado
  insert into pedidos (empresa_id, sitio_id, empleado_id, creado_por, prioridad, fecha_necesaria, observaciones,
                       estado, motivo_rechazo, aprobado_por, aprobado_en, created_at)
  values (v_emp, s5, e09, v_dir, 'baja', v_hoy - 3, 'Las mopas están gastadas', 'rechazado',
          'Se entregaron la semana pasada; usar las del sitio.', v_dir, now() - interval '5 days 20 hours', now() - interval '6 days')
  returning id into v_ped;
  insert into pedido_items (empresa_id, pedido_id, material_id, cantidad) values (v_emp, v_ped, pg_temp.mat(v_emp, 'ACC-003'), 4);

  -- #2 entregado, con remito y consumo imputado al sitio
  insert into pedidos (empresa_id, sitio_id, empleado_id, creado_por, prioridad, fecha_necesaria, observaciones,
                       estado, aprobado_por, aprobado_en, created_at)
  values (v_emp, s2, e13, v_dir, 'alta', v_hoy - 1, 'Reposición de quirófanos', 'aprobado',
          v_dir, now() - interval '2 days 22 hours', now() - interval '3 days')
  returning id into v_ped;
  insert into pedido_items (empresa_id, pedido_id, material_id, cantidad, cantidad_aprobada, cantidad_entregada)
  select v_emp, v_ped, pg_temp.mat(v_emp, x.codigo), x.cant, x.cant, x.cant
    from (values ('LIM-005', 4), ('BOL-002', 6), ('EPP-001', 3), ('PAP-002', 5)) as x(codigo, cant);
  insert into entregas (empresa_id, pedido_id, deposito_id, recibe_nombre, entregado_por, created_at)
  values (v_emp, v_ped, dep_central, 'Marta Gómez', v_dir, now() - interval '1 day') returning id into v_entrega;
  insert into entrega_items (empresa_id, entrega_id, pedido_item_id, material_id, cantidad)
  select v_emp, v_entrega, pi.id, pi.material_id, pi.cantidad from pedido_items pi where pi.pedido_id = v_ped;
  insert into stock_movimientos (empresa_id, tipo, material_id, deposito_id, cantidad, costo_unitario, sitio_id,
                                 referencia_tipo, referencia_id, autor_id, created_at)
  select v_emp, 'consumo', pi.material_id, dep_central, pi.cantidad, m.costo_unitario, s2, 'entrega', v_entrega, v_dir, now() - interval '1 day'
    from pedido_items pi join materiales m on m.id = pi.material_id where pi.pedido_id = v_ped;
  update pedidos set estado = 'entregado' where id = v_ped;

  -- #3 pendiente
  insert into pedidos (empresa_id, sitio_id, empleado_id, creado_por, prioridad, fecha_necesaria, observaciones, created_at)
  values (v_emp, s3, e07, v_dir, 'normal', v_hoy + 2, null, now() - interval '20 hours') returning id into v_ped;
  insert into pedido_items (empresa_id, pedido_id, material_id, cantidad)
  select v_emp, v_ped, pg_temp.mat(v_emp, x.codigo), x.cant from (values ('PAP-001', 4), ('LIM-004', 3)) as x(codigo, cant);

  -- #4 aprobado (con ajuste de cantidades), listo para entregar
  insert into pedidos (empresa_id, sitio_id, empleado_id, creado_por, prioridad, fecha_necesaria, estado, aprobado_por, aprobado_en, created_at)
  values (v_emp, s1, e01, v_dir, 'normal', v_hoy + 1, 'aprobado', v_dir, now() - interval '10 hours', now() - interval '1 day')
  returning id into v_ped;
  insert into pedido_items (empresa_id, pedido_id, material_id, cantidad, cantidad_aprobada)
  select v_emp, v_ped, pg_temp.mat(v_emp, x.codigo), x.cant, x.aprob
    from (values ('PAP-001', 6, 5), ('ACC-002', 10, 10), ('LIM-004', 6, 6)) as x(codigo, cant, aprob);

  -- #5 pendiente urgente
  insert into pedidos (empresa_id, sitio_id, empleado_id, creado_por, prioridad, fecha_necesaria, observaciones, created_at)
  values (v_emp, s4, e08, v_dir, 'urgente', v_hoy, 'Derrame en muelle 2: se usó todo el desengrasante', now() - interval '3 hours')
  returning id into v_ped;
  insert into pedido_items (empresa_id, pedido_id, material_id, cantidad)
  select v_emp, v_ped, pg_temp.mat(v_emp, x.codigo), x.cant from (values ('LIM-003', 3), ('ACC-001', 10), ('BOL-001', 4)) as x(codigo, cant);

  -- ===================================================================
  -- Recorridos de supervisión
  -- ===================================================================
  -- Cerrado, con firma del cliente: 8 de 10 puntos cumplen → 80 %
  insert into recorridos (empresa_id, sitio_id, supervisor_id, plantilla_id, observaciones, created_at)
  values (v_emp, s1, v_dir, pl_recorrido, 'Recorrido mensual con la administración del edificio', now() - interval '5 days')
  returning id into v_rr;
  insert into recorrido_puntos (empresa_id, recorrido_id, orden, area, descripcion, cumple, observacion)
  select v_emp, v_rr, t.orden, t.area, t.descripcion,
         t.orden not in (2, 4),
         case t.orden when 2 then 'Marcas en la puerta giratoria del hall' when 4 then 'Faltaban toallas en el baño del piso 9' end
    from checklist_tareas t where t.plantilla_id = pl_recorrido;
  update recorridos set estado = 'cerrado', cumplimiento_pct = 80.0, firmante_nombre = 'Pablo Ríos (Administración)',
                        cerrado_en = now() - interval '5 days' + interval '50 minutes'
   where id = v_rr;

  -- Abierto, a medio evaluar
  insert into recorridos (empresa_id, sitio_id, supervisor_id, plantilla_id, created_at)
  values (v_emp, s2, v_dir, pl_recorrido, now() - interval '30 minutes') returning id into v_rr;
  insert into recorrido_puntos (empresa_id, recorrido_id, orden, area, descripcion, cumple, observacion)
  select v_emp, v_rr, t.orden, t.area, t.descripcion,
         case when t.orden <= 5 then t.orden <> 3 end,
         case when t.orden = 3 then 'Sanitario del box 4 con sarro' end
    from checklist_tareas t where t.plantilla_id = pl_recorrido;

  -- ===================================================================
  -- Reclamos (QR, portal y panel) con sus dos relojes
  -- ===================================================================
  insert into reclamos (empresa_id, sitio_id, cliente_id, origen, descripcion, ubicacion, urgencia, contacto_nombre, contacto_telefono,
                        estado, responsable_id, respuesta, primera_respuesta_en, resuelto_en, created_at, updated_at)
  select v_emp, x.sitio, (select cliente_id from sitios where id = x.sitio), x.origen, x.descripcion, x.ubicacion, x.urgencia,
         x.contacto, x.tel, x.estado,
         case when x.estado <> 'abierto' then v_dir end, x.respuesta,
         case when x.resp_min is not null then now() - x.hace + make_interval(mins => x.resp_min) end,
         case when x.sol_min is not null then now() - x.hace + make_interval(mins => x.sol_min) end,
         now() - x.hace, now() - x.hace + make_interval(mins => coalesce(x.sol_min, x.resp_min, 0))
    from (values
      (interval '12 days', s1, 'qr', 'Falta papel higiénico en el baño de hombres', 'Piso 7, baño de hombres', 'media', 'Carlos (recepción)', null,
        'resuelto', 'Repuesto. Agregamos el control de insumos a la ronda de las 11.', 25, 90),
      (interval '9 days', s2, 'portal', 'La sala de espera de guardia quedó con el piso húmedo sin cartel de advertencia', 'Guardia, planta baja', 'alta', 'Dra. Andrea Luna', null,
        'resuelto', 'Se colocaron carteles y se reforzó el procedimiento con el turno tarde.', 10, 45),
      (interval '7 days', s3, 'qr', 'Los cestos del patio no se vaciaron', 'Patio central', 'baja', null, null,
        'resuelto', 'Vaciados. Se sumó el patio al checklist de cierre.', 120, 300),
      (interval '5 days', s6, 'qr', 'Olor fuerte en la oficina 3B', 'Oficina 3B', 'baja', 'Sofía', '11 5555-0101',
        'fuera_alcance', 'Proviene del aire acondicionado del edificio; lo derivamos a la administración.', 60, null),
      (interval '3 days', s4, 'panel', 'Derrame de aceite en el muelle 2', 'Muelle de carga 2', 'alta', 'Mariano Quiroga', null,
        'resuelto', 'Contenido y limpiado con desengrasante. Área liberada.', 15, 70),
      (interval '1 day', s2, 'qr', 'Dispenser de alcohol en gel vacío', 'Pasillo de internación, 2º piso', 'media', null, null,
        'en_proceso', 'Pedimos reposición al depósito; se completa hoy.', 30, null),
      (interval '5 hours', s1, 'qr', 'Vidrios del hall de entrada con marcas', 'Hall, planta baja', 'baja', null, null,
        'abierto', null, null, null),
      (interval '40 minutes', s3, 'portal', 'Baño de nivel inicial sin jabón', 'Nivel inicial', 'media', 'Prof. Ricardo Vega', null,
        'abierto', null, null, null)
    ) as x(hace, sitio, origen, descripcion, ubicacion, urgencia, contacto, tel, estado, respuesta, resp_min, sol_min)
   order by x.hace desc;

  -- ===================================================================
  -- Comercial: prospectos y cotizaciones
  -- (valores calculados con lib/domain/cotizador.ts y los parámetros por defecto)
  -- ===================================================================
  select id into v_param from cotizador_parametros where empresa_id = v_emp order by version desc limit 1;
  if v_param is null then
    insert into cotizador_parametros (empresa_id, valores, creado_por) values (v_emp, '{
      "salario_hora": 4000, "cargas_sociales_pct": 27, "aguinaldo_vacaciones_pct": 13.5,
      "art_seguros_pct": 8, "adicional_nocturno_pct": 20, "adicional_finde_pct": 50,
      "uniforme_persona_mes": 25000, "transporte_dia": 3000, "supervision_pct": 6,
      "estructura_pct": 10, "margen_pct": 20, "iva_pct": 21 }'::jsonb, v_dir) returning id into v_param;
  end if;

  insert into prospectos (empresa_id, nombre, contacto, email, telefono, rubro, etapa, valor_estimado, proxima_accion, proxima_fecha, notas, responsable_id, created_at)
  values (v_emp, 'Edificio Corporativo Catalinas', 'Federico Arias', 'farias@catalinas.example.com', '11 5236-4400', 'Oficinas', 'propuesta',
          6274572.73, 'Llamar para revisar la propuesta', v_hoy + 2, '3 pisos de oficinas, turno mañana.', v_dir, now() - interval '12 days')
  returning id into v_pr1;
  insert into prospectos (empresa_id, nombre, contacto, email, telefono, rubro, etapa, valor_estimado, proxima_accion, proxima_fecha, notas, responsable_id, created_at)
  values (v_emp, 'Hotel Plaza Recoleta', 'Silvina Duarte', 'sduarte@plazarecoleta.example.com', '11 4807-1200', 'Hotelería', 'negociacion',
          20549595.21, 'Reunión con gerencia general', v_hoy + 5, 'Pide cobertura 24 x 7 con fines de semana.', v_dir, now() - interval '20 days')
  returning id into v_pr2;
  insert into prospectos (empresa_id, nombre, contacto, email, telefono, rubro, etapa, proxima_accion, proxima_fecha, responsable_id, created_at) values
    (v_emp, 'Supermercados del Oeste', 'Hernán Molina', 'hmolina@superoeste.example.com', '11 4629-5000', 'Retail', 'visita',
     'Visita técnica a la sucursal Morón', v_hoy + 1, v_dir, now() - interval '6 days'),
    (v_emp, 'Instituto Técnico Avellaneda', 'Laura Pereyra', 'lpereyra@ita.example.com', '11 4201-3300', 'Educación', 'contactado',
     'Enviar presentación institucional', v_hoy + 3, v_dir, now() - interval '3 days'),
    (v_emp, 'Laboratorios Andinos', 'Tomás Ibarra', 'tibarra@labandinos.example.com', '11 4580-9100', 'Industria', 'nuevo',
     'Primer llamado', v_hoy, v_dir, now() - interval '4 hours');
  insert into prospectos (empresa_id, nombre, contacto, email, rubro, etapa, valor_estimado, notas, responsable_id, created_at)
  values (v_emp, 'Gimnasio Fuerza Urbana', 'Julieta Sosa', 'jsosa@fuerzaurbana.example.com', 'Deportes', 'perdido',
          4038956.55, 'Eligió un proveedor más barato, sin supervisión.', v_dir, now() - interval '30 days')
  returning id into v_pr6;
  insert into prospectos (empresa_id, nombre, contacto, rubro, etapa, valor_estimado, cliente_id, notas, responsable_id, created_at)
  values (v_emp, 'Logística Parque Sur S.A.', 'Mariano Quiroga', 'Logística', 'ganado', 5100000, c4,
          'Convertido en cliente.', v_dir, now() - interval '60 days');

  insert into cotizaciones (empresa_id, prospecto_id, destinatario, descripcion, datos, parametros_id, resultado, total_mensual, validez_dias, estado, creado_por, created_at)
  values (v_emp, v_pr6, 'Gimnasio Fuerza Urbana', 'Limpieza de salas y vestuarios, 6 h diarias de lunes a sábado',
    '{"personas":2,"horasDia":6,"diasSemana":5,"diasFinde":1,"pctNocturno":0,"materialesMes":90000,"equiposMes":0,"otrosMes":0}',
    v_param,
    '{"horasMes":311.76,"desglose":{"salariosYAdicionales":1350960,"aguinaldoCargasArt":655215.6,"uniformesYTransporte":205880,"materialesYEquipos":90000,"supervisionYEstructura":368328.9,"margen":667596.12,"iva":700975.93},"costoTotal":2670384.5,"precioNeto":3337980.62,"precioHoraNeto":10706.89,"totalConIva":4038956.55}',
    4038956.55, 15, 'rechazada', v_dir, now() - interval '28 days');
  insert into cotizaciones (empresa_id, prospecto_id, destinatario, descripcion, datos, parametros_id, resultado, total_mensual, validez_dias, estado, creado_por, created_at)
  values (v_emp, v_pr2, 'Hotel Plaza Recoleta', 'Servicio integral 24 x 7: habitaciones, áreas comunes y turno noche',
    '{"personas":6,"horasDia":8,"diasSemana":5,"diasFinde":2,"pctNocturno":33,"materialesMes":450000,"equiposMes":90000,"otrosMes":30000}',
    v_param,
    '{"horasMes":1454.88,"desglose":{"salariosYAdicionales":7034968.32,"aguinaldoCargasArt":3411959.64,"uniformesYTransporte":695580,"materialesYEquipos":570000,"supervisionYEstructura":1874001.27,"margen":3396627.31,"iva":3566458.67},"costoTotal":13586509.23,"precioNeto":16983136.54,"precioHoraNeto":11673.22,"totalConIva":20549595.21}',
    20549595.21, 30, 'enviada', v_dir, now() - interval '10 days');
  insert into cotizaciones (empresa_id, prospecto_id, destinatario, descripcion, datos, parametros_id, resultado, total_mensual, validez_dias, estado, creado_por, created_at)
  values (v_emp, v_pr1, 'Edificio Corporativo Catalinas', 'Limpieza de oficinas, 3 personas de lunes a viernes, turno mañana',
    '{"personas":3,"horasDia":8,"diasSemana":5,"diasFinde":0,"pctNocturno":0,"materialesMes":180000,"equiposMes":40000,"otrosMes":0}',
    v_param,
    '{"horasMes":519.6,"desglose":{"salariosYAdicionales":2078400,"aguinaldoCargasArt":1008024,"uniformesYTransporte":269850,"materialesYEquipos":220000,"supervisionYEstructura":572203.84,"margen":1037119.46,"iva":1088975.43},"costoTotal":4148477.84,"precioNeto":5185597.3,"precioHoraNeto":9979.98,"totalConIva":6274572.73}',
    6274572.73, 15, 'enviada', v_dir, now() - interval '4 days');

  -- ===================================================================
  -- Avisos adicionales
  -- ===================================================================
  perform notificar(v_emp, 'licencias.aprobar', 'licencia', 'Licencia por aprobar · Diego Herrera',
    'Estudio, ' || to_char(v_hoy + 5, 'DD/MM'), '/panel/ausencias');
  perform notificar(v_emp, 'personal.ver', 'documento', 'Vencido: Curso · Nahuel Castro',
    'Manipulación de residuos patogénicos', '/panel/personal/' || e06);

  select count(*) into n_turnos from turnos where empresa_id = v_emp;
  select count(*) into n_fichajes from fichajes where empresa_id = v_emp;
  raise notice 'Datos de demostración cargados: % turnos, % fichajes.', n_turnos, n_fichajes;
end $$;

commit;
