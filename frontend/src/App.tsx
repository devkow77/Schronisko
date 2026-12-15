import { useEffect } from "react";
import { createBrowserRouter, Outlet, useLocation } from "react-router";
import { RouterProvider } from "react-router/dom";
import { Navbar, Footer, NavbarOnlyLayout } from "@/components/layout/shared";
import { AdoptionChatBox } from "@/components/shared";
import {
  HomePage,
  RegisterPage,
  LoginPage,
  VerifyEmailPage,
  ForgotPasswordPage,
  ResetPasswordPage,
  AnimalsPage,
  TypeAnimalPage,
  FoundAnimalsPage,
  HowToHelp,
  FaqPage,
  ContactPage,
  TermsPage,
  PrivacyPage,
  BlogPage,
  NotFoundPage,
  RouteErrorPage,
  BlogPostPage,
  NewsletterUnsubscribePage,
  FavouritesAnimalsPage,
  AnimalPage,
} from "@/pages";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui";
import { AuthProvider } from "./context/AuthContext";
import { AccountPage, PersonalDataFormPage } from "./pages/client";
import {
  AdminAnimalsPage,
  EditAnimalPage,
  AnimalPreviewPage,
  AddAnimalPage,
  AdminWorkersPage,
  EditUserPage,
  AddUserPage,
  AdminAdoptionsPage,
  AdminVetsPage,
  AddVetPage,
  EditVetPage,
  AdminStatisticsPage,
  AdminCagesPage,
  AddCagePage,
  WorkWeekPage,
} from "./pages/admin";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";
import {
  AdminAccountPage,
  WorkerUsersPage,
  EditAdoptionPage,
  MedicalRecordsPage,
  AddMedicalRecordPage,
  EditMedicalRecordPage,
  DailyAnimalNeedsPage,
  MyDailyDutiesPage,
  AnimalDemandsPage,
  AddDemandPage,
} from "./pages/worker";

const queryClient = new QueryClient();

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

function Layout() {
  return (
    <>
      <ScrollToTop />
      <Navbar />
      <Outlet />
      <Footer />
      <AdoptionChatBox />
    </>
  );
}

const router = createBrowserRouter([
  {
    errorElement: <RouteErrorPage />,
    children: [
  // SCIEZKI OGÓLNE //
  {
    element: <Layout />,
    children: [
      {
        path: "/",
        element: <HomePage />,
      },
      {
        path: "/zwierzeta",
        element: <AnimalsPage />,
      },
      {
        path: "/zwierzeta/psy",
        element: <TypeAnimalPage />,
      },
      {
        path: "/zwierzeta/koty",
        element: <TypeAnimalPage />,
      },
      {
        path: "/zwierzeta/kroliki",
        element: <TypeAnimalPage />,
      },
      {
        path: "/zwierzeta/króliki",
        element: <TypeAnimalPage />,
      },
      {
        path: "/zwierzeta/:id",
        element: <AnimalPage />,
      },
      {
        path: "/znalezione-zwierzeta",
        element: <FoundAnimalsPage />,
      },
      {
        path: "/jak-pomoc",
        element: <HowToHelp />,
      },
      {
        path: "/faq",
        element: <FaqPage />,
      },
      {
        path: "/kontakt",
        element: <ContactPage />,
      },
      {
        path: "/regulamin",
        element: <TermsPage />,
      },
      {
        path: "/polityka-prywatnosci",
        element: <PrivacyPage />,
      },
      {
        path: "/blog",
        element: <BlogPage />,
      },
      {
        path: "/blog/:slug",
        element: <BlogPostPage />,
      },
      {
        path: "/newsletter/wypisz/:token",
        element: <NewsletterUnsubscribePage />,
      },
      {
        path: "/ulubione-zwierzeta",
        element: <FavouritesAnimalsPage />,
      },
    ],
  },
  {
    path: "/rejestracja",
    element: <RegisterPage />,
  },
  {
    path: "/weryfikacja-email",
    element: <VerifyEmailPage />,
  },
  {
    path: "/reset-hasla",
    element: <ForgotPasswordPage />,
  },
  {
    path: "/reset-hasla/:token",
    element: <ResetPasswordPage />,
  },
  {
    path: "/login",
    element: <LoginPage />,
  },
  {
    path: "*",
    element: <NotFoundPage />,
  },
  // SCIEZKI UŻYTKOWNIKA //
  {
    element: (
      <ProtectedRoute requiredRole={["UZYTKOWNIK"]}>
        <NavbarOnlyLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        path: "/konto",
        element: <AccountPage />,
      },
      {
        path: "/konto/formularz",
        element: <PersonalDataFormPage />,
      },
    ],
  },
  // SCIEZKI ADMINISTRATORA //
  {
    element: (
      <ProtectedRoute requiredRole={["ADMINISTRATOR"]}>
        <NavbarOnlyLayout />
      </ProtectedRoute>
    ),
    path: "/admin",
    children: [
      {
        path: "/admin/konto",
        element: <AdminAccountPage />,
      },
      {
        path: "/admin/pracownicy",
        element: <AdminWorkersPage />,
      },
      {
        path: "/admin/uzytkownicy",
        element: <WorkerUsersPage />,
      },
      {
        path: "/admin/uzytkownicy/:id/edycja",
        element: <EditUserPage />,
      },
      {
        path: "/admin/uzytkownicy/dodaj",
        element: <AddUserPage />,
      },
      {
        path: "/admin/weterynarze",
        element: <AdminVetsPage />,
      },
      {
        path: "/admin/weterynarze/dodaj",
        element: <AddVetPage />,
      },
      {
        path: "/admin/weterynarze/:id/edycja",
        element: <EditVetPage />,
      },
      {
        path: "/admin/statystyki",
        element: <AdminStatisticsPage />,
      },
      {
        path: "/admin/tydzien-pracy",
        element: <WorkWeekPage />,
      },
    ],
  },
  // SCIEZKI TYLKO ADMINISTRATORA (poza /admin) //
  {
    element: (
      <ProtectedRoute requiredRole={["ADMINISTRATOR"]}>
        <NavbarOnlyLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        path: "/pracownik/codzienne-obowiazki",
        element: <DailyAnimalNeedsPage />,
      },
    ],
  },
  // SCIEZKI PRACOWNIKA //
  {
    element: (
      <ProtectedRoute requiredRole={["PRACOWNIK"]}>
        <NavbarOnlyLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        path: "/pracownik/moje-obowiazki",
        element: <MyDailyDutiesPage />,
      },
    ],
  },
  // SCIEZKI PRACOWNIKA I ADMINISTRATORA //
  {
    element: (
      <ProtectedRoute requiredRole={["ADMINISTRATOR", "PRACOWNIK"]}>
        <NavbarOnlyLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        path: "/pracownik/zwierzeta",
        element: <AdminAnimalsPage />,
      },
      {
        path: "/pracownik/zwierzeta/:id/edycja",
        element: <EditAnimalPage />,
      },
      {
        path: "/pracownik/zwierzeta/:id/podglad",
        element: <AnimalPreviewPage />,
      },
      {
        path: "/pracownik/zwierzeta/dodaj",
        element: <AddAnimalPage />,
      },
      {
        path: "/admin/klatki",
        element: <AdminCagesPage />,
      },
      {
        path: "/admin/klatki/dodaj",
        element: <AddCagePage />,
      },
      {
        path: "/admin/adopcje",
        element: <AdminAdoptionsPage />,
      },
      {
        path: "/pracownik/adopcje/:id/edycja",
        element: <EditAdoptionPage />,
      },
      {
        path: "/pracownik/raporty-medyczne",
        element: <MedicalRecordsPage />,
      },
      {
        path: "/pracownik/raporty-medyczne/dodaj",
        element: <AddMedicalRecordPage />,
      },
      {
        path: "/pracownik/raporty-medyczne/:id/edycja",
        element: <EditMedicalRecordPage />,
      },
      {
        path: "/pracownik/zapotrzebowania-zwierzat",
        element: <AnimalDemandsPage />,
      },
      {
        path: "/pracownik/zapotrzebowania-zwierzat/dodaj",
        element: <AddDemandPage />,
      },
      {
        path: "/pracownik/konto",
        element: <AdminAccountPage />,
      },
    ],
  },
    ],
  },
]);

function App() {
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster position="top-center" />
      </QueryClientProvider>
    </AuthProvider>
  );
}

export default App;
