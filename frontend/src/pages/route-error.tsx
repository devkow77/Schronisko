import { useEffect } from "react";
import { isRouteErrorResponse, Link, useRouteError } from "react-router";
import { Button } from "@/components/ui";

const RouteErrorPage = () => {
  const error = useRouteError();

  useEffect(() => {
    document.title = "Błąd | Schronisko";
  }, []);

  const message = isRouteErrorResponse(error)
    ? "Nie udało się otworzyć tej strony."
    : "Coś poszło nie tak podczas wyświetlania strony.";

  return (
    <main>
      <section
        aria-labelledby="route-error-heading"
        className="flex h-screen w-screen flex-col items-center justify-center space-y-4 px-4"
      >
        <h1
          id="route-error-heading"
          className="text-4xl font-bold text-green-900 md:text-6xl"
        >
          Coś poszło nie tak
        </h1>
        <p className="max-w-xl text-center text-sm leading-6 font-medium md:text-base md:leading-7">
          {message} Odśwież stronę albo wróć na początek.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button
            variant="success"
            type="button"
            onClick={() => window.location.reload()}
          >
            Odśwież stronę
          </Button>
          <Button variant="default" asChild>
            <Link to="/">Strona główna</Link>
          </Button>
        </div>
      </section>
    </main>
  );
};

export default RouteErrorPage;
