import { Printer } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatDateBR, getSectorName } from '../../lib/formatters';
import type { Employee } from '../../types/rh';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';

export function EmployeeRecordModal({
  employee,
  onClose
}: {
  employee: Employee | null;
  onClose: () => void;
}) {
  const { state } = useApp();

  if (!employee) return null;

  const address =
    employee.addressFull ||
    [employee.street, employee.houseNumber, employee.neighborhood, employee.city]
      .filter(Boolean)
      .join(', ') + (employee.cep ? ` - CEP ${employee.cep}` : '');

  const dependents =
    employee.dependents === 'Sim' && employee.dependentsList.length
      ? employee.dependentsList.join(', ')
      : 'Não informado';

  const children =
    employee.hasChildren === 'Sim' && employee.childrenList.length
      ? employee.childrenList
          .map((x) => `${x.name || ''}${x.age !== '' && x.age != null ? ` (${x.age} anos)` : ''}`)
          .join(', ')
      : 'Não informado';

  const courses = state.courses.filter((x) => x.employeeId === employee.id);
  const credentials = state.credentials.filter((x) => x.employeeId === employee.id);

  const handlePrint = () => {
    document.body.classList.add('employee-record-mode');
    window.addEventListener(
      'afterprint',
      () => document.body.classList.remove('employee-record-mode'),
      { once: true }
    );
    window.print();
  };

  const Item = ({
    label,
    value,
    full = false
  }: {
    label: string;
    value?: string | null;
    full?: boolean;
  }) => (
    <div
      className={`border-b border-dotted border-slate-300 py-1.5 text-xs ${
        full ? 'col-span-1 sm:col-span-2' : ''
      }`}
    >
      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
        {label}
      </span>
      <span className="font-medium text-slate-900">{value || 'Não informado'}</span>
    </div>
  );

  return (
    <Modal
      open={Boolean(employee)}
      onClose={onClose}
      title={`Ficha cadastral — ${employee.name}`}
      size="lg"
      backdropClassName="employee-record-modal-backdrop"
      cardClassName="employee-record-modal-card"
      chromeClassName="employee-record-modal-chrome"
      bodyClassName="employee-record-modal-body"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Fechar
          </Button>
          <Button onClick={handlePrint}>
            <Printer className="h-4 w-4" />
            Imprimir ficha
          </Button>
        </>
      }
    >
      <div className="bg-white text-slate-900 rounded-xl border border-slate-200 p-6 space-y-5">
        <div className="flex items-center gap-4 border-b-2 border-[#0b3b6e] pb-4">
          <div className="flex h-12 w-32 shrink-0 items-center justify-center">
            <img
              src="/assets/logo-horizontal.png"
              alt="Catering MCZ"
              className="max-h-full max-w-full object-contain"
            />
          </div>
          <div>
            <h3 className="text-lg font-extrabold tracking-tight text-[#071b36]">FICHA CADASTRAL</h3>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Catering MCZ — RH Control
            </p>
          </div>
        </div>

        <div>
          <h4 className="mb-2 border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider text-[#0b3b6e]">
            Dados pessoais
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            <Item label="Nome completo" value={employee.name} full />
            <Item label="CPF" value={employee.cpf} />
            <Item label="Data de nascimento" value={formatDateBR(employee.birthDate)} />
            <Item label="Sexo" value={employee.sex} />
            <Item label="Estado civil" value={employee.maritalStatus} />
            <Item label="Telefone / WhatsApp" value={employee.phone} />
            <Item label="E-mail" value={employee.email} />
            <Item label="Situação" value={employee.status === 'ativo' ? 'Ativo' : 'Inativo'} />
          </div>
        </div>

        <div>
          <h4 className="mb-2 border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider text-[#0b3b6e]">
            Dados profissionais
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            <Item label="Função" value={employee.role} />
            <Item label="Setor" value={getSectorName(state.sectors, employee.sectorId)} />
            <Item label="Data de admissão" value={formatDateBR(employee.admission)} />
            <Item label="Exame periódico" value={formatDateBR(employee.periodicDate)} />
            <Item label="Horário de entrada" value={employee.entry} />
            <Item label="Horário de saída" value={employee.exit} />
          </div>
        </div>

        <div>
          <h4 className="mb-2 border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider text-[#0b3b6e]">
            Endereço
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            <Item label="Endereço completo" value={address} full />
            <Item label="Rua / Avenida" value={employee.street || employee.address} />
            <Item label="Número" value={employee.houseNumber} />
            <Item label="Bairro" value={employee.neighborhood} />
            <Item label="Cidade" value={employee.city} />
            <Item label="CEP" value={employee.cep} />
          </div>
        </div>

        <div>
          <h4 className="mb-2 border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider text-[#0b3b6e]">
            Dependentes e filhos
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            <Item label="Possui dependentes?" value={employee.dependents} />
            <Item label="Dependentes" value={dependents} full />
            <Item label="Possui filhos?" value={employee.hasChildren} />
            <Item label="Filhos" value={children} full />
          </div>
        </div>

        <div>
          <h4 className="mb-2 border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider text-[#0b3b6e]">
            Documentos e habilitação
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            <Item label="CNH" value={employee.cnhType} />
            <Item label="Vencimento da CNH" value={formatDateBR(employee.cnhExpiry)} />
            <Item label="Observações" value={employee.notes} full />
          </div>
        </div>

        <div>
          <h4 className="mb-2 border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider text-[#0b3b6e]">
            Cursos cadastrados
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            {courses.length ? (
              courses.map((c) => (
                <Item
                  key={c.id}
                  label={c.name}
                  value={`${formatDateBR(c.start)} a ${formatDateBR(c.expiry)}`}
                  full
                />
              ))
            ) : (
              <Item label="Cursos" value="Nenhum curso cadastrado" full />
            )}
          </div>
        </div>

        <div>
          <h4 className="mb-2 border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider text-[#0b3b6e]">
            Credenciais
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            {credentials.length ? (
              credentials.map((q) => (
                <Item
                  key={q.id}
                  label={q.type}
                  value={`Data: ${formatDateBR(q.date)}${
                    q.expiry ? ` | Vencimento: ${formatDateBR(q.expiry)}` : ''
                  }`}
                  full
                />
              ))
            ) : (
              <Item label="Credenciais" value="Nenhuma credencial cadastrada" full />
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
