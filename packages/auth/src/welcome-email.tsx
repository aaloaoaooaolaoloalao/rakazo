/** @jsxRuntime automatic */
import type { TransactionalEmail } from "@rakazo/adapter-kit";
import { Text } from "react-email";
import { Button, emailText, greeting, message } from "./email.js";

export function welcomeEmail(
  user: { email: string; name: string },
  unsubscribeUrl: string,
  locale = "en",
  appUrl = "/",
): Promise<TransactionalEmail> {
  const say = emailText(locale);
  return message(
    user.email,
    locale,
    say("Welcome to SparkAI"),
    <>
      <Text>{greeting(say, user.name)}</Text>
      <Text>{say("We're glad you're here.")}</Text>
      <Text>
        {say(
          "SparkAI gives you AI agents on a persistent cloud computer. You can run several agents for different roles, and nothing is sent without your approval.",
        )}
      </Text>
      <Button href={appUrl}>{say("Open SparkAI")}</Button>
      <Text style={{ marginTop: "24px" }}>{say("— The SparkAI team")}</Text>
    </>,
    unsubscribeUrl,
  );
}
