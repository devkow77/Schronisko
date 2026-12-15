import { useEffect, type ReactNode } from "react";
import { Container } from "@/components/ui";
import AdminDashboardNavbar from "@/components/layout/admin/DashboardNavbar";
import WorkerDashboardNavbar from "@/components/layout/worker/DashboardNavbar";
import { useAuth } from "@/context/AuthContext";

type DashboardPageProps = {
  title: string;
  description?: ReactNode;
  /** Element nad tytułem (np. badge statusu). */
  eyebrow?: ReactNode;
  /** Element w jednej linii z tytułem, po jego prawej stronie. */
  titleAddon?: ReactNode;
  showNavbar?: boolean;
  children: ReactNode;
};

const DashboardPage = ({
  title,
  description,
  eyebrow,
  titleAddon,
  showNavbar = true,
  children,
}: DashboardPageProps) => {
  const { user } = useAuth();
  const isWorker = user?.role === "PRACOWNIK";

  useEffect(() => {
    document.title = `${title} | Schronisko`;
  }, [title]);

  return (
    <main>
      <Container className="mb-6 space-y-12 md:mb-10 md:space-y-16">
        <section
          id="info"
          aria-labelledby="dashboard-heading"
          className="space-y-6"
        >
          <div className="space-y-2">
            {eyebrow != null && <div>{eyebrow}</div>}
            <h1
              id="dashboard-heading"
              className="flex flex-wrap items-center gap-x-4 gap-y-2 text-3xl font-bold text-green-900 md:text-5xl"
            >
              <span>{title}</span>
              {titleAddon}
            </h1>
            {description != null && (
              <p className="text-sm leading-6 font-medium md:text-base md:leading-7">
                {description}
              </p>
            )}
          </div>
          {showNavbar &&
            (isWorker ? <WorkerDashboardNavbar /> : <AdminDashboardNavbar />)}
        </section>
        {children}
      </Container>
    </main>
  );
};

export default DashboardPage;
